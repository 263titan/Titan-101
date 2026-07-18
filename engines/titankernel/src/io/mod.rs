use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum IoPriority {
    Critical,
    High,
    Normal,
    Low,
    Background,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum IoDirection {
    Read,
    Write,
    ReadWrite,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum IoDeviceKind {
    Usb,
    Network,
    Disk,
    Serial,
    Gpio,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IoRequest {
    pub id: u64,
    pub device_id: u64,
    pub direction: IoDirection,
    pub priority: IoPriority,
    pub size: usize,
    pub deadline_ms: Option<u64>,
    pub tag: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IoCompletion {
    pub request_id: u64,
    pub bytes_transferred: usize,
    pub latency_us: u64,
    pub success: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IoStats {
    pub total_requests: u64,
    pub completed: u64,
    pub failed: u64,
    pub bytes_read: u64,
    pub bytes_written: u64,
    pub avg_latency_us: f64,
    pub queue_depth: u32,
    pub deadline_misses: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceDescriptor {
    pub id: u64,
    pub name: String,
    pub kind: IoDeviceKind,
    pub max_throughput_bps: u64,
    pub supports_dma: bool,
}

pub struct IoScheduler {
    queues: Vec<Vec<IoRequest>>,
    completed: Vec<IoCompletion>,
    stats: IoStats,
    next_request_id: u64,
}

impl IoScheduler {
    pub fn new() -> Self {
        Self {
            queues: vec![Vec::new(); 5],
            completed: Vec::new(),
            stats: IoStats {
                total_requests: 0,
                completed: 0,
                failed: 0,
                bytes_read: 0,
                bytes_written: 0,
                avg_latency_us: 0.0,
                queue_depth: 0,
                deadline_misses: 0,
            },
            next_request_id: 1,
        }
    }

    fn priority_index(p: IoPriority) -> usize {
        match p {
            IoPriority::Critical => 0,
            IoPriority::High => 1,
            IoPriority::Normal => 2,
            IoPriority::Low => 3,
            IoPriority::Background => 4,
        }
    }

    pub fn submit(&mut self, mut req: IoRequest) {
        req.id = self.next_request_id;
        self.next_request_id += 1;
        let idx = Self::priority_index(req.priority);
        self.queues[idx].push(req);
        self.stats.total_requests += 1;
        self.stats.queue_depth += 1;
    }

    pub fn dequeue_next(&mut self) -> Option<IoRequest> {
        for queue in &mut self.queues {
            if let Some(req) = queue.first().cloned() {
                queue.remove(0);
                self.stats.queue_depth = self.stats.queue_depth.saturating_sub(1);
                return Some(req);
            }
        }
        None
    }

    pub fn complete(&mut self, completion: IoCompletion) {
        self.completed.push(completion.clone());
        if completion.success {
            self.stats.completed += 1;
            let total = self.completed.len() as f64;
            self.stats.avg_latency_us =
                (self.stats.avg_latency_us * (total - 1.0) + completion.latency_us as f64) / total;
        } else {
            self.stats.failed += 1;
        }
    }

    pub fn peek_next(&self) -> Option<&IoRequest> {
        for queue in &self.queues {
            if let Some(req) = queue.first() {
                return Some(req);
            }
        }
        None
    }

    pub fn stats(&self) -> &IoStats {
        &self.stats
    }

    pub fn queue_depth(&self) -> u32 {
        self.stats.queue_depth
    }

    pub fn clear(&mut self) {
        for queue in &mut self.queues {
            queue.clear();
        }
        self.stats.queue_depth = 0;
    }
}

impl Default for IoScheduler {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_req(priority: IoPriority) -> IoRequest {
        IoRequest {
            id: 0,
            device_id: 1,
            direction: IoDirection::Read,
            priority,
            size: 512,
            deadline_ms: None,
            tag: 0,
        }
    }

    #[test]
    fn submit_increments_id() {
        let mut sched = IoScheduler::new();
        sched.submit(make_req(IoPriority::Normal));
        sched.submit(make_req(IoPriority::Normal));
        assert_eq!(sched.stats.total_requests, 2);
        assert_eq!(sched.queue_depth(), 2);
    }

    #[test]
    fn dequeue_respects_priority() {
        let mut sched = IoScheduler::new();
        sched.submit(make_req(IoPriority::Low));
        sched.submit(make_req(IoPriority::Critical));
        sched.submit(make_req(IoPriority::Normal));

        let r = sched.dequeue_next().unwrap();
        assert_eq!(r.priority, IoPriority::Critical);
        let r = sched.dequeue_next().unwrap();
        assert_eq!(r.priority, IoPriority::Normal);
        let r = sched.dequeue_next().unwrap();
        assert_eq!(r.priority, IoPriority::Low);
    }

    #[test]
    fn complete_success() {
        let mut sched = IoScheduler::new();
        sched.submit(make_req(IoPriority::Normal));
        let req = sched.dequeue_next().unwrap();
        sched.complete(IoCompletion {
            request_id: req.id,
            bytes_transferred: 512,
            latency_us: 100,
            success: true,
            error: None,
        });
        assert_eq!(sched.stats.completed, 1);
        assert_eq!(sched.stats.failed, 0);
    }

    #[test]
    fn complete_failure() {
        let mut sched = IoScheduler::new();
        sched.submit(make_req(IoPriority::High));
        let req = sched.dequeue_next().unwrap();
        sched.complete(IoCompletion {
            request_id: req.id,
            bytes_transferred: 0,
            latency_us: 50,
            success: false,
            error: Some("timeout".into()),
        });
        assert_eq!(sched.stats.completed, 0);
        assert_eq!(sched.stats.failed, 1);
    }

    #[test]
    fn avg_latency_calculation() {
        let mut sched = IoScheduler::new();
        for _ in 0..3 {
            sched.submit(make_req(IoPriority::Normal));
        }
        for i in 0..3 {
            let req = sched.dequeue_next().unwrap();
            sched.complete(IoCompletion {
                request_id: req.id,
                bytes_transferred: 64,
                latency_us: (i + 1) * 100,
                success: true,
                error: None,
            });
        }
        assert!((sched.stats.avg_latency_us - 200.0).abs() < 1.0);
    }

    #[test]
    fn clear_drains_all_queues() {
        let mut sched = IoScheduler::new();
        sched.submit(make_req(IoPriority::Low));
        sched.submit(make_req(IoPriority::High));
        sched.clear();
        assert_eq!(sched.queue_depth(), 0);
        assert!(sched.dequeue_next().is_none());
    }

    #[test]
    fn dequeue_empty() {
        let mut sched = IoScheduler::new();
        assert!(sched.dequeue_next().is_none());
    }

    #[test]
    fn peek_does_not_consume() {
        let mut sched = IoScheduler::new();
        sched.submit(make_req(IoPriority::Critical));
        assert!(sched.peek_next().is_some());
        assert_eq!(sched.queue_depth(), 1);
    }
}
