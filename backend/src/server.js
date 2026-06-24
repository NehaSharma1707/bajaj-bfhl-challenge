const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Identity fields (user-provided)
const USER_ID = 'neha_15082004';
const EMAIL_ID = 'neha1344.be23@chitkrarauniversity.edu.in';
const COLLEGE_ROLL_NUMBER = '2311981344';

function isValidEdge(raw) {
  // input already trimmed by caller
  return /^[A-Z]->[A-Z]$/.test(raw);
}

function parseEdge(edgeStr) {
  // edgeStr valid like A->B
  const [p, c] = edgeStr.split('->');
  return { parent: p, child: c };
}

function lexLess(a, b) {
  return a < b;
}

function buildHierarchyForRoot(root, allowedChildrenEdgesByParent) {
  // Build nested object from outgoing edges following first-parent-wins.
  // allowedChildrenEdgesByParent: Map(parent -> Map(child -> childNodeObject))

  const visited = new Set();

  function dfs(node) {
    if (visited.has(node)) {
      // In a DAG we shouldn't revisit in a way that causes cycles, but guard anyway.
      return {};
    }
    visited.add(node);
    const childrenMap = allowedChildrenEdgesByParent.get(node);
    if (!childrenMap) return {};
    const out = {};
    for (const child of childrenMap.keys()) {
      out[child] = dfs(child);
    }
    visited.delete(node);
    return out;
  }

  return { [root]: dfs(root) };
}

function detectDirectedCycle(nodesSet, outgoingMap) {
  // outgoingMap: Map(u -> Set(v))
  // returns boolean
  const nodes = Array.from(nodesSet);
  const color = new Map();
  for (const n of nodes) color.set(n, 0); // 0 unvisited, 1 visiting, 2 done

  function dfs(u) {
    color.set(u, 1);
    const outs = outgoingMap.get(u) || new Set();
    for (const v of outs) {
      if (!nodesSet.has(v)) continue;
      const c = color.get(v) || 0;
      if (c === 1) return true;
      if (c === 0 && dfs(v)) return true;
    }
    color.set(u, 2);
    return false;
  }

  for (const n of nodes) {
    if ((color.get(n) || 0) === 0) {
      if (dfs(n)) return true;
    }
  }
  return false;
}

function longestPathDepth(root, outgoingMap) {
  // Depth = number of nodes on longest root->leaf path.
  const memo = new Map();
  function dp(u) {
    if (memo.has(u)) return memo.get(u);
    const outs = outgoingMap.get(u) || new Set();
    if (!outs.size) {
      memo.set(u, 1);
      return 1;
    }
    let best = 0;
    for (const v of outs) {
      best = Math.max(best, dp(v));
    }
    memo.set(u, 1 + best);
    return memo.get(u);
  }
  return dp(root);
}

function computeResult(data) {
  const invalid_entries = [];
  const duplicate_edges = [];

  // Step 1: validate and normalize
  const seenEdge = new Set();
  const uniqueEdges = []; // first occurrence only

  for (const item of data || []) {
    const trimmed = String(item ?? '').trim();
    if (!trimmed) {
      invalid_entries.push(item);
      continue;
    }

    if (!isValidEdge(trimmed)) {
      // self-loop treated as invalid per spec, included in regex? A->A allowed by regex, so handle separately
      if (/^[A-Z]->[A-Z]$/.test(trimmed) && trimmed[0] === trimmed[2]) {
        invalid_entries.push(trimmed);
      } else {
        invalid_entries.push(trimmed);
      }
      continue;
    }

    const edgeKey = trimmed;
    if (seenEdge.has(edgeKey)) {
      if (!duplicate_edges.includes(trimmed)) duplicate_edges.push(trimmed);
      continue;
    }

    // Discard self-loop
    const { parent, child } = parseEdge(trimmed);
    if (parent === child) {
      invalid_entries.push(trimmed);
      continue;
    }

    seenEdge.add(edgeKey);
    uniqueEdges.push({ parent, child, raw: trimmed });
  }

  // Step 2: build directed maps for unique edges with multi-parent rule (first parent wins)
  // For each child, record first parent.
  const childFirstParent = new Map(); // child -> parent

  const outgoingMap = new Map(); // u -> Set(v)
  const incomingMap = new Map(); // v -> parent chosen

  for (const { parent, child } of uniqueEdges) {
    if (!childFirstParent.has(child)) {
      childFirstParent.set(child, parent);
      if (!outgoingMap.has(parent)) outgoingMap.set(parent, new Set());
      outgoingMap.get(parent).add(child);
      incomingMap.set(child, parent);
    } else {
      // child already has a parent, discard silently (multi-parent case)
      continue;
    }
  }

  // Step 3: connected components on undirected version of unique edges
  const undirectedAdj = new Map();
  const nodesSet = new Set();

  for (const [u, set] of outgoingMap.entries()) {
    nodesSet.add(u);
    for (const v of set) {
      nodesSet.add(v);
      if (!undirectedAdj.has(u)) undirectedAdj.set(u, new Set());
      if (!undirectedAdj.has(v)) undirectedAdj.set(v, new Set());
      undirectedAdj.get(u).add(v);
      undirectedAdj.get(v).add(u);
    }
  }

  const visited = new Set();
  const groups = [];

  for (const start of nodesSet) {
    if (visited.has(start)) continue;
    const comp = new Set();
    const stack = [start];
    visited.add(start);
    while (stack.length) {
      const u = stack.pop();
      comp.add(u);
      const neighbors = undirectedAdj.get(u) || new Set();
      for (const w of neighbors) {
        if (!visited.has(w)) {
          visited.add(w);
          stack.push(w);
        }
      }
    }
    groups.push(comp);
  }

  // If group contains isolated nodes (shouldn't happen), depth=1.

  const hierarchies = [];
  let total_trees = 0;
  let total_cycles = 0;
  let largest_tree_root = null;
  let largest_tree_depth = -1;

  for (const comp of groups) {
    const sorted = Array.from(comp).sort();
    const rootCandidate = sorted[0];

    const outgoingForComp = new Map();
    for (const u of comp) {
      const outs = outgoingMap.get(u) || new Set();
      const filtered = new Set();
      for (const v of outs) if (comp.has(v)) filtered.add(v);
      outgoingForComp.set(u, filtered);
    }

    const hasCycle = detectDirectedCycle(comp, outgoingForComp);
    if (hasCycle) {
      total_cycles++;
      hierarchies.push({ root: rootCandidate, tree: {}, has_cycle: true });
      continue;
    }

    // Find roots: nodes never appearing as child in any valid chosen edge
    const allChildren = new Set();
    for (const [u, set] of outgoingForComp.entries()) {
      for (const v of set) allChildren.add(v);
    }

    let roots = [];
    for (const node of comp) {
      if (!allChildren.has(node)) roots.push(node);
    }
    if (!roots.length) roots = [rootCandidate];

    // Problem spec: there can be multiple independent trees - but each component could yield multiple roots.
    // We'll create a hierarchy for each root.
    roots.sort();

    for (const root of roots) {
      // Build nested tree using outgoingForComp
      const allowedChildrenEdgesByParent = new Map();
      for (const u of comp) {
        const outs = outgoingForComp.get(u) || new Set();
        allowedChildrenEdgesByParent.set(u, new Map(Array.from(outs).map(v => [v, {}])));
      }

      // Depth
      const depth = longestPathDepth(root, outgoingForComp);
      // Tree object: {root:{...}}
      // Since buildHierarchyForRoot expects Map(parent -> Map(child -> ...)), adapt
      // We'll just compute recursively based on outgoingForComp.
      function build(u, stack = new Set()) {
        if (stack.has(u)) return {};
        stack.add(u);
        const outs = outgoingForComp.get(u) || new Set();
        const obj = {};
        for (const v of outs) {
          obj[v] = build(v, stack);
        }
        stack.delete(u);
        return obj;
      }

      const tree = build(root, new Set());

      hierarchies.push({ root, tree: { [root]: tree[root] ? tree[root] : tree }, depth });

      total_trees++;

      if (depth > largest_tree_depth || (depth === largest_tree_depth && lexLess(root, largest_tree_root))) {
        largest_tree_depth = depth;
        largest_tree_root = root;
      }
    }
  }

  // Fix tree shaping: above nesting is wrong; ensure correct structure as per spec.
  // We'll normalize each non-cyclic hierarchy's tree to be the nested object under root key.
  for (const h of hierarchies) {
    if (h.has_cycle) continue;
    // h.tree currently might be {root: {root:{...}}} due to earlier build. Normalize.
    if (h.tree && Object.keys(h.tree).length === 1 && Object.keys(h.tree)[0] === h.root) {
      // ok
    } else if (h.tree && Object.keys(h.tree).length === 1) {
      h.tree = { [h.root]: h.tree[Object.keys(h.tree)[0]] };
    }
  }

  return {
    user_id: USER_ID,
    email_id: EMAIL_ID,
    college_roll_number: COLLEGE_ROLL_NUMBER,
    hierarchies,
    invalid_entries,
    duplicate_edges,
    summary: {
      total_trees,
      total_cycles,
      largest_tree_root: largest_tree_root || ''
    }
  };
}

app.post('/bfhl', (req, res) => {
  try {
    const body = req.body || {};
    const data = Array.isArray(body.data) ? body.data : [];
    const result = computeResult(data);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/', (req, res) => {
  res.send('BFHL API running');
});

const port = process.env.PORT || 3001;
app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});
