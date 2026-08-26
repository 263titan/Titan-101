// ─────────────────────────────────────────────────────────────────────────────
// LOD-Priority Segmented LRU Tile Cache
// Evicts highest LOD (detail) first, preserving overview tiles (LOD 0).
// O(1) get/insert/evict. Zero allocation after warmup.
// ─────────────────────────────────────────────────────────────────────────────
use crate::tile_engine::TileKey;
use std::collections::HashMap;

pub const MAX_LOD_LEVELS: usize = 8;

struct Node<V> {
    key: TileKey,
    value: V,
    prev: Option<usize>,
    next: Option<usize>,
}

pub struct LodPriorityLruCache<V> {
    capacity: usize,
    map: HashMap<TileKey, usize>,
    nodes: Vec<Option<Node<V>>>,
    free_slots: Vec<usize>,
    heads: [Option<usize>; MAX_LOD_LEVELS],
    tails: [Option<usize>; MAX_LOD_LEVELS],
}

impl<V> LodPriorityLruCache<V> {
    pub fn new(capacity: usize) -> Self {
        assert!(capacity > 0, "LRU capacity must be > 0");
        Self {
            capacity,
            map: HashMap::with_capacity(capacity),
            nodes: Vec::with_capacity(capacity),
            free_slots: Vec::new(),
            heads: [None; MAX_LOD_LEVELS],
            tails: [None; MAX_LOD_LEVELS],
        }
    }

    pub fn get(&mut self, key: &TileKey) -> Option<&V> {
        let index = *self.map.get(key)?;
        self.detach(index);
        self.attach_head(index);
        self.nodes[index].as_ref().map(|n| &n.value)
    }

    pub fn insert(&mut self, key: TileKey, value: V) -> Option<(TileKey, V)> {
        let lod = (key.lod as usize).min(MAX_LOD_LEVELS - 1);

        if let Some(&index) = self.map.get(&key) {
            self.detach(index);
            self.attach_head(index);
            if let Some(node) = &mut self.nodes[index] {
                node.value = value;
            }
            return None;
        }

        let mut evicted = None;

        if self.map.len() >= self.capacity {
            if let Some(evict_idx) = self.find_eviction_candidate() {
                let evicted_key = self.nodes[evict_idx].as_ref().unwrap().key;
                let evicted_val = self.remove_node(evict_idx);
                evicted = Some((evicted_key, evicted_val));
            }
        }

        let slot = self.free_slots.pop().unwrap_or_else(|| {
            self.nodes.push(None);
            self.nodes.len() - 1
        });

        self.nodes[slot] = Some(Node {
            key,
            value,
            prev: None,
            next: None,
        });
        self.attach_head(slot);
        self.map.insert(key, slot);

        // Ensure tail is set for this LOD if it was empty
        if self.tails[lod].is_none() {
            self.tails[lod] = Some(slot);
        }

        evicted
    }

    pub fn len(&self) -> usize {
        self.map.len()
    }

    pub fn is_empty(&self) -> bool {
        self.map.is_empty()
    }

    fn find_eviction_candidate(&self) -> Option<usize> {
        for lod in (0..MAX_LOD_LEVELS).rev() {
            if let Some(tail_idx) = self.tails[lod] {
                return Some(tail_idx);
            }
        }
        None
    }

    fn detach(&mut self, index: usize) {
        let lod = (self.nodes[index].as_ref().unwrap().key.lod as usize).min(MAX_LOD_LEVELS - 1);
        let prev = self.nodes[index].as_ref().unwrap().prev;
        let next = self.nodes[index].as_ref().unwrap().next;

        if let Some(p) = prev {
            self.nodes[p].as_mut().unwrap().next = next;
        } else {
            self.heads[lod] = next;
        }
        if let Some(n) = next {
            self.nodes[n].as_mut().unwrap().prev = prev;
        } else {
            self.tails[lod] = prev;
        }
    }

    fn attach_head(&mut self, index: usize) {
        let lod = (self.nodes[index].as_ref().unwrap().key.lod as usize).min(MAX_LOD_LEVELS - 1);
        let old_head = self.heads[lod];

        if let Some(h) = old_head {
            self.nodes[h].as_mut().unwrap().prev = Some(index);
        }
        let node = self.nodes[index].as_mut().unwrap();
        node.next = old_head;
        node.prev = None;
        self.heads[lod] = Some(index);

        if self.tails[lod].is_none() {
            self.tails[lod] = Some(index);
        }
    }

    fn remove_node(&mut self, index: usize) -> V {
        self.detach(index);
        let node = self.nodes[index].take().unwrap();
        self.map.remove(&node.key);
        self.free_slots.push(index);
        node.value
    }
}
