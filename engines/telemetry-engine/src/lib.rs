//! Titan Telemetry Engine
//!
//! High-throughput machine metrics aggregator plus the predictive analytics
//! core for Digital Twin (v0.2.0):
//!
//! - `aggregate` — uptime, error codes, hardware wear, ink/media consumption.
//! - `weibull` — two-parameter Weibull lifetime model with MLE fitting.
//! - `health` — composite 0–100 health index over live sensor telemetry.
//! - `degradation` — per-fleet printhead degradation curves and life forecasts.
//! - `rul` — remaining-useful-life forecasts over smoothed health history.

pub mod degradation;
pub mod health;
pub mod rul;
pub mod weibull;

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

/// Represents an event or metric from a machine
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TelemetryEvent {
    pub machine_id: String,
    pub timestamp: u64,
    pub event_type: EventType,
    pub payload: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum EventType {
    /// A job started or completed
    JobStatus,
    /// An error or warning from the machine firmware
    Error,
    /// Wear metrics (e.g., cut distance, carriage cycles)
    WearMetric,
    /// Consumables (e.g., ink volume used, media length used)
    Consumable,
}

/// A simple in-memory aggregator for telemetry data
pub struct TelemetryAggregator {
    // A map of machine_id to a list of their events
    events: Arc<Mutex<HashMap<String, Vec<TelemetryEvent>>>>,
}

impl TelemetryAggregator {
    pub fn new() -> Self {
        Self {
            events: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    /// Ingests a new telemetry event from the field
    pub fn ingest(&self, event: TelemetryEvent) {
        let mut map = self.events.lock().unwrap();
        map.entry(event.machine_id.clone()).or_default().push(event);
    }

    /// Retrieves all events for a given machine
    pub fn get_events(&self, machine_id: &str) -> Vec<TelemetryEvent> {
        let map = self.events.lock().unwrap();
        map.get(machine_id).cloned().unwrap_or_default()
    }
}

impl Default for TelemetryAggregator {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_telemetry_ingestion() {
        let aggregator = TelemetryAggregator::new();
        let event = TelemetryEvent {
            machine_id: "plotter-01".to_string(),
            timestamp: 1629837234,
            event_type: EventType::WearMetric,
            payload: r#"{"distance_mm": 5000}"#.to_string(),
        };

        aggregator.ingest(event);

        let events = aggregator.get_events("plotter-01");
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].machine_id, "plotter-01");
    }

    #[test]
    fn test_high_throughput_ingestion() {
        use std::thread;
        use std::time::Instant;

        let aggregator = Arc::new(TelemetryAggregator::new());
        let num_threads = 10;
        let events_per_thread = 1000;

        let start_time = Instant::now();
        let mut handles = vec![];

        for t in 0..num_threads {
            let agg = Arc::clone(&aggregator);
            let handle = thread::spawn(move || {
                let machine_id = format!("machine-{}", t);
                for i in 0..events_per_thread {
                    let event = TelemetryEvent {
                        machine_id: machine_id.clone(),
                        timestamp: i as u64,
                        event_type: EventType::JobStatus,
                        payload: format!("Payload {}", i),
                    };
                    agg.ingest(event);
                }
            });
            handles.push(handle);
        }

        for handle in handles {
            handle.join().unwrap();
        }

        let duration = start_time.elapsed();
        println!(
            "Ingested {} events in {:?}",
            num_threads * events_per_thread,
            duration
        );

        // Assert speed (should easily handle 10,000 items under 1 second)
        assert!(duration.as_secs_f64() < 1.0, "Ingestion too slow");

        // Verify counts
        for t in 0..num_threads {
            let machine_id = format!("machine-{}", t);
            let events = aggregator.get_events(&machine_id);
            assert_eq!(events.len(), events_per_thread);
        }
    }
}
