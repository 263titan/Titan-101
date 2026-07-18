use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum MemoryKind {
    Heap,
    MmapFile,
    SharedProcess,
    GpuLocal,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum AccessPattern {
    Sequential,
    Random,
    WriteOnceReadMany,
    ReadManyWriteRare,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RegionDescriptor {
    pub size: usize,
    pub kind: MemoryKind,
    pub access: AccessPattern,
    pub tag: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryRegion {
    pub id: u64,
    pub size: usize,
    pub kind: MemoryKind,
    pub access: AccessPattern,
    pub tag: u32,
    pub allocated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RingBufferDescriptor {
    pub capacity: usize,
    pub element_size: usize,
    pub lock_free: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RingBuffer {
    pub id: u64,
    pub capacity: usize,
    pub element_size: usize,
    pub head: usize,
    pub tail: usize,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryStats {
    pub regions_allocated: u32,
    pub total_allocated: u64,
    pub total_capacity: u64,
    pub ring_buffers: u32,
    pub fragmentation_ratio: f64,
}

pub struct MemoryManager {
    regions: Vec<MemoryRegion>,
    heap: Vec<u8>,
    heap_offset: usize,
    ring_buffers: Vec<RingBuffer>,
    ring_data: Vec<Vec<u8>>,
    next_region_id: u64,
    next_ring_id: u64,
}

impl MemoryManager {
    pub fn new(initial_heap_size: usize) -> Self {
        Self {
            regions: Vec::new(),
            heap: vec![0u8; initial_heap_size],
            heap_offset: 0,
            ring_buffers: Vec::new(),
            ring_data: Vec::new(),
            next_region_id: 1,
            next_ring_id: 1,
        }
    }

    pub fn allocate_region(&mut self, desc: &RegionDescriptor) -> Result<MemoryRegion, String> {
        let id = self.next_region_id;
        self.next_region_id += 1;

        match desc.kind {
            MemoryKind::Heap => {
                let aligned = (desc.size + 63) & !63;
                let new_offset = self.heap_offset + aligned;
                if new_offset > self.heap.len() {
                    let need = new_offset - self.heap.len();
                    let extra = need.max(self.heap.len() / 2);
                    self.heap.resize(self.heap.len() + extra, 0);
                }
                self.heap_offset = new_offset;
            }
            MemoryKind::MmapFile => {
                self.heap_offset += desc.size;
            }
            MemoryKind::SharedProcess => {
                self.heap_offset += desc.size;
            }
            MemoryKind::GpuLocal => {
                self.heap_offset += desc.size;
            }
        }

        let region = MemoryRegion {
            id,
            size: desc.size,
            kind: desc.kind,
            access: desc.access,
            tag: desc.tag,
            allocated: true,
        };
        self.regions.push(region.clone());
        Ok(region)
    }

    pub fn free_region(&mut self, id: u64) -> Result<(), String> {
        self.regions
            .iter_mut()
            .find(|r| r.id == id)
            .map(|r| r.allocated = false)
            .ok_or_else(|| format!("region {id} not found"))?;
        Ok(())
    }

    pub fn create_ring_buffer(
        &mut self,
        desc: &RingBufferDescriptor,
    ) -> Result<RingBuffer, String> {
        let id = self.next_ring_id;
        self.next_ring_id += 1;
        let total = desc.capacity * desc.element_size;
        self.ring_data.push(vec![0u8; total]);
        let rb = RingBuffer {
            id,
            capacity: desc.capacity,
            element_size: desc.element_size,
            head: 0,
            tail: 0,
            count: 0,
        };
        self.ring_buffers.push(rb.clone());
        Ok(rb)
    }

    pub fn ring_push(&mut self, id: u64, data: &[u8]) -> Result<(), String> {
        let idx = self
            .ring_buffers
            .iter()
            .position(|r| r.id == id)
            .ok_or_else(|| format!("ring buffer {id} not found"))?;

        let rb = &mut self.ring_buffers[idx];
        if rb.count >= rb.capacity {
            return Err("ring buffer full".into());
        }
        if data.len() != rb.element_size {
            return Err(format!(
                "element size mismatch: expected {} got {}",
                rb.element_size,
                data.len()
            ));
        }

        let offset = rb.head * rb.element_size;
        self.ring_data[idx][offset..offset + rb.element_size].copy_from_slice(data);
        rb.head = (rb.head + 1) % rb.capacity;
        rb.count += 1;
        Ok(())
    }

    pub fn ring_pop(&mut self, id: u64) -> Result<Vec<u8>, String> {
        let idx = self
            .ring_buffers
            .iter()
            .position(|r| r.id == id)
            .ok_or_else(|| format!("ring buffer {id} not found"))?;

        let rb = &mut self.ring_buffers[idx];
        if rb.count == 0 {
            return Err("ring buffer empty".into());
        }

        let offset = rb.tail * rb.element_size;
        let data = self.ring_data[idx][offset..offset + rb.element_size].to_vec();
        rb.tail = (rb.tail + 1) % rb.capacity;
        rb.count -= 1;
        Ok(data)
    }

    pub fn stats(&self) -> MemoryStats {
        let total: u64 = self
            .regions
            .iter()
            .filter(|r| r.allocated)
            .map(|r| r.size as u64)
            .sum();
        let total_cap = self.heap.len() as u64;
        let allocated = self.regions.iter().filter(|r| r.allocated).count() as u32;
        let frag = if total_cap > 0 {
            1.0 - (total as f64 / total_cap as f64)
        } else {
            0.0
        };
        MemoryStats {
            regions_allocated: allocated,
            total_allocated: total,
            total_capacity: total_cap,
            ring_buffers: self.ring_buffers.len() as u32,
            fragmentation_ratio: frag,
        }
    }
}

impl Default for MemoryManager {
    fn default() -> Self {
        Self::new(1024 * 1024)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn alloc_heap_region() {
        let mut mm = MemoryManager::new(64);
        let r = mm
            .allocate_region(&RegionDescriptor {
                size: 128,
                kind: MemoryKind::Heap,
                access: AccessPattern::WriteOnceReadMany,
                tag: 0,
            })
            .unwrap();
        assert_eq!(r.size, 128);
        assert!(r.allocated);
        assert!(mm.free_region(r.id).is_ok());
    }

    #[test]
    fn alloc_mmap_region() {
        let mut mm = MemoryManager::default();
        let r = mm
            .allocate_region(&RegionDescriptor {
                size: 4096,
                kind: MemoryKind::MmapFile,
                access: AccessPattern::Sequential,
                tag: 1,
            })
            .unwrap();
        assert_eq!(r.kind, MemoryKind::MmapFile);
        assert_eq!(r.tag, 1);
    }

    #[test]
    fn heap_grows() {
        let mut mm = MemoryManager::new(32);
        for i in 0..10 {
            mm.allocate_region(&RegionDescriptor {
                size: 64,
                kind: MemoryKind::Heap,
                access: AccessPattern::Random,
                tag: i,
            })
            .unwrap();
        }
        assert!(mm.heap.len() > 32);
    }

    #[test]
    fn free_nonexistent() {
        let mut mm = MemoryManager::default();
        assert!(mm.free_region(999).is_err());
    }

    #[test]
    fn ring_buffer_push_pop() {
        let mut mm = MemoryManager::default();
        let rb = mm
            .create_ring_buffer(&RingBufferDescriptor {
                capacity: 4,
                element_size: 4,
                lock_free: false,
            })
            .unwrap();

        mm.ring_push(rb.id, b"abba").unwrap();
        mm.ring_push(rb.id, b"cddc").unwrap();
        assert_eq!(mm.ring_buffers[0].count, 2);

        let d1 = mm.ring_pop(rb.id).unwrap();
        assert_eq!(&d1, b"abba");
        let d2 = mm.ring_pop(rb.id).unwrap();
        assert_eq!(&d2, b"cddc");
        assert!(mm.ring_pop(rb.id).is_err());
    }

    #[test]
    fn ring_buffer_full() {
        let mut mm = MemoryManager::default();
        let rb = mm
            .create_ring_buffer(&RingBufferDescriptor {
                capacity: 2,
                element_size: 2,
                lock_free: false,
            })
            .unwrap();
        mm.ring_push(rb.id, b"ab").unwrap();
        mm.ring_push(rb.id, b"cd").unwrap();
        assert!(mm.ring_push(rb.id, b"ef").is_err());
    }

    #[test]
    fn ring_buffer_size_mismatch() {
        let mut mm = MemoryManager::default();
        let rb = mm
            .create_ring_buffer(&RingBufferDescriptor {
                capacity: 4,
                element_size: 4,
                lock_free: false,
            })
            .unwrap();
        assert!(mm.ring_push(rb.id, b"abc").is_err());
    }

    #[test]
    fn stats_tracking() {
        let mut mm = MemoryManager::new(1024);
        let s = mm.stats();
        assert_eq!(s.regions_allocated, 0);

        let _r = mm
            .allocate_region(&RegionDescriptor {
                size: 512,
                kind: MemoryKind::Heap,
                access: AccessPattern::Sequential,
                tag: 0,
            })
            .unwrap();
        let s = mm.stats();
        assert_eq!(s.regions_allocated, 1);
        assert_eq!(s.total_allocated, 512);
    }
}
