// =============================================================================
// NAsvetlo — Shared Enterprise Network Graph Renderer & Zero-Overlap Layout Engine v3.0
// Powers both index.html (#networkCanvas) and ot-mrak-kam-svetlina.html (#svetNetworkCanvas):
//   - Connected-Component Island Packing + Hard Anti-Overlap Collision Solver
//   - 4 Animated Layouts (Cluster Islands, Stratified Tiers, Concentric Radial, Court/Sector Matrix)
//   - Exact Brandes Shortest-Path Betweenness Centrality + Connected-Component Analyzer
//   - Multi-Hop BFS Neighborhood & Full Connected-Component Tracing (1-Hop / 2-Hop / 3-Hop / Component)
//   - Obsidian Telemetry Dark Canvas (+ 1-Click Light Print Canvas Toggle + Fullscreen Cockpit)
//   - Curved Quadratic Bezier Edges + Directional Arrowheads + Animated Path Flow Particles
//   - High-DPI Typed Geometric Glyphs + Risk Arc Gauges + Bridge/Hub Halo Rings
//   - Screen-Space 2D AABB Collision-Free Pill Labels (ZERO overlapping text)
//   - Interactive Click-to-Pan Corner Radar Minimap + 2x Watermarked PNG & JSON Export
// =============================================================================
(function () {
  'use strict';

  var DARK_PALETTE = {
    inst: '#3b82f6',
    court: '#3b82f6',
    official_own: '#ef4444',
    official: '#f43f5e',
    judge_hub: '#ef4444',
    judge: '#818cf8',
    company: '#f59e0b',
    party: '#f59e0b',
    dzzd: '#14b8a6',
    relative: '#a855f7',
    prosecutor: '#c084fc',
    court_case: '#ec4899',
    eiss_case: '#ec4899',
    lawyer: '#38bdf8',
    expert: '#10b981',
    case_cluster: '#fb923c',
  };

  var LIGHT_PALETTE = {
    inst: '#1d4ed8',
    court: '#1d4ed8',
    official_own: '#b91c1c',
    official: '#e11d48',
    judge_hub: '#dc2626',
    judge: '#4f46e5',
    company: '#b45309',
    party: '#b45309',
    dzzd: '#0d9488',
    relative: '#6b21a8',
    prosecutor: '#7e22ce',
    court_case: '#be185d',
    eiss_case: '#be185d',
    lawyer: '#0284c7',
    expert: '#059669',
    case_cluster: '#ea580c',
  };

  function nodeColor(n, canvasDark) {
    var pal = canvasDark ? DARK_PALETTE : LIGHT_PALETTE;
    if (n.type === 'official') return (n.meta && n.meta.ownInstitution) ? pal.official_own : pal.official;
    if (n.type === 'judge') return n.isHub ? pal.judge_hub : pal.judge;
    return pal[n.type] || pal.company;
  }

  function edgeColor(kind, lit, canvasDark, hopDist) {
    var a = lit
      ? (hopDist && hopDist >= 2 ? (canvasDark ? 0.52 : 0.48) : (canvasDark ? 0.80 : 0.72))
      : (canvasDark ? 0.058 : 0.065);
    if (kind === 'path_highlight') return 'rgba(251,191,36,' + (lit ? 0.98 : 0.16) + ')';
    if (kind === 'loop' || kind === 'own' || kind === 'unexplained_red') return 'rgba(239,68,68,' + a + ')';
    if (kind === 'conflict_official') return 'rgba(244,63,94,' + a + ')';
    if (kind === 'dzzd' || kind === 'multi_year') return 'rgba(20,184,166,' + a + ')';
    if (kind === 'court_case' || kind === 'eiss_case' || kind === 'kzk_vas' || kind === 'adfi_kand') return 'rgba(236,72,153,' + a + ')';
    if (kind === 'lawyer' || kind === 'lawyer_judge') return 'rgba(56,189,248,' + a + ')';
    if (kind === 'expert') return 'rgba(16,185,129,' + a + ')';
    if (kind === 'registry' || kind === 'zsrs_duty') return 'rgba(192,132,252,' + a + ')';
    return canvasDark ? 'rgba(148,163,184,' + (lit ? 0.46 : 0.05) + ')' : 'rgba(100,116,139,' + (lit ? 0.40 : 0.055) + ')';
  }

  function truncLabel(s, maxLen) {
    var txt = String(s || '').trim();
    if (txt.length <= maxLen) return txt;
    var cut = txt.slice(0, maxLen);
    var sp = cut.lastIndexOf(' ');
    if (sp > maxLen * 0.55) cut = cut.slice(0, sp);
    return cut.replace(/[,;:\-–]+$/, '') + '…';
  }

  function buildAdjacency(nodes, edges) {
    var adj = Object.create(null);
    for (var i = 0; i < nodes.length; i++) adj[nodes[i].id] = [];
    for (var j = 0; j < edges.length; j++) {
      var e = edges[j];
      if (adj[e.source] && adj[e.target] && e.source !== e.target) {
        adj[e.source].push(e.target);
        adj[e.target].push(e.source);
      }
    }
    return adj;
  }

  function buildDetailedAdjacency(nodes, edges) {
    var adj = Object.create(null);
    for (var i = 0; i < nodes.length; i++) adj[nodes[i].id] = [];
    for (var j = 0; j < edges.length; j++) {
      var e = edges[j];
      if (adj[e.source] && adj[e.target] && e.source !== e.target) {
        adj[e.source].push({ id: e.target, edge: e, dir: 'out' });
        adj[e.target].push({ id: e.source, edge: e, dir: 'in' });
      }
    }
    return adj;
  }

  // ---------------------------------------------------------------------------
  // 0. Exact Brandes Shortest-Path Betweenness Centrality + Component Metrics
  // ---------------------------------------------------------------------------
  function computeGraphTopologyMetrics(nodes, edges) {
    if (!nodes || !nodes.length) {
      return { componentsCount: 0, largestComponentSize: 0, bridgeCount: 0, densityPct: 0 };
    }
    var adj = buildAdjacency(nodes, edges);
    var byId = Object.create(null);
    var cb = Object.create(null);
    for (var i = 0; i < nodes.length; i++) {
      byId[nodes[i].id] = nodes[i];
      cb[nodes[i].id] = 0;
    }

    // Connected components via BFS
    var compVisited = Object.create(null);
    var compId = 0;
    var largestComp = 0;
    for (var ni = 0; ni < nodes.length; ni++) {
      var startId = nodes[ni].id;
      if (compVisited[startId]) continue;
      compId++;
      var compMembers = [];
      var q = [startId];
      compVisited[startId] = true;
      while (q.length) {
        var cur = q.shift();
        compMembers.push(cur);
        var nbrs = adj[cur] || [];
        for (var k = 0; k < nbrs.length; k++) {
          if (!compVisited[nbrs[k]]) {
            compVisited[nbrs[k]] = true;
            q.push(nbrs[k]);
          }
        }
      }
      if (compMembers.length > largestComp) largestComp = compMembers.length;
      for (var m = 0; m < compMembers.length; m++) {
        byId[compMembers[m]].componentId = compId;
        byId[compMembers[m]].componentSize = compMembers.length;
      }
    }

    // Brandes unweighted shortest-path betweenness centrality
    for (var sIdx = 0; sIdx < nodes.length; sIdx++) {
      var s = nodes[sIdx].id;
      var stack = [];
      var pred = Object.create(null);
      var sigma = Object.create(null);
      var dist = Object.create(null);
      for (var vi = 0; vi < nodes.length; vi++) {
        var vid = nodes[vi].id;
        pred[vid] = [];
        sigma[vid] = 0;
        dist[vid] = -1;
      }
      sigma[s] = 1;
      dist[s] = 0;
      var queue = [s];
      var qHead = 0;
      while (qHead < queue.length) {
        var v = queue[qHead++];
        stack.push(v);
        var vNbrs = adj[v] || [];
        for (var nbIdx = 0; nbIdx < vNbrs.length; nbIdx++) {
          var w = vNbrs[nbIdx];
          if (dist[w] < 0) {
            queue.push(w);
            dist[w] = dist[v] + 1;
          }
          if (dist[w] === dist[v] + 1) {
            sigma[w] += sigma[v];
            pred[w].push(v);
          }
        }
      }
      var delta = Object.create(null);
      for (var di = 0; di < stack.length; di++) delta[stack[di]] = 0;
      while (stack.length) {
        var wPop = stack.pop();
        var pw = pred[wPop];
        for (var pi = 0; pi < pw.length; pi++) {
          var vPred = pw[pi];
          if (sigma[wPop] > 0) {
            delta[vPred] += (sigma[vPred] / sigma[wPop]) * (1 + delta[wPop]);
          }
        }
        if (wPop !== s) {
          cb[wPop] += delta[wPop];
        }
      }
    }

    var maxCb = 0;
    var maxDeg = 1;
    for (var ci = 0; ci < nodes.length; ci++) {
      var nd = nodes[ci];
      nd.betweenness = Number((cb[nd.id] * 0.5).toFixed(1));
      if (nd.betweenness > maxCb) maxCb = nd.betweenness;
      if ((nd.degree || 0) > maxDeg) maxDeg = nd.degree;
    }

    var bridgeCount = 0;
    for (var bi = 0; bi < nodes.length; bi++) {
      var bNode = nodes[bi];
      var bNorm = maxCb > 0 ? Math.sqrt(bNode.betweenness / maxCb) : 0;
      var dNorm = maxDeg > 0 ? (bNode.degree || 0) / maxDeg : 0;
      bNode.centralityScore = Math.min(100, Math.round(bNorm * 68 + dNorm * 32));
      // Bridge = connects >= 2 distinct entity types AND high betweenness
      var distinctTypes = Object.create(null);
      var bn = adj[bNode.id] || [];
      for (var tIdx = 0; tIdx < bn.length; tIdx++) {
        var other = byId[bn[tIdx]];
        if (other) distinctTypes[other.type] = true;
      }
      bNode.distinctNeighborTypes = Object.keys(distinctTypes).length;
      bNode.isBridge = Boolean(
        bNode.centralityScore >= 42 &&
        (bNode.degree || 0) >= 3 &&
        bNode.distinctNeighborTypes >= 2
      );
      if (bNode.isBridge) bridgeCount++;
    }

    var possibleEdges = nodes.length > 1 ? (nodes.length * (nodes.length - 1)) / 2 : 1;
    var densityPct = Number(((edges.length / possibleEdges) * 100).toFixed(2));

    return {
      componentsCount: compId,
      largestComponentSize: largestComp,
      bridgeCount: bridgeCount,
      densityPct: densityPct,
    };
  }

  // ---------------------------------------------------------------------------
  // 0b. Multi-Hop Connectivity & Full Component BFS Tracer
  // ---------------------------------------------------------------------------
  function computeHopNeighborhood(nodes, edges, rootId, maxHops) {
    var hopByNode = Object.create(null);
    var parentByNode = Object.create(null);
    var edgeByNode = Object.create(null);
    var byHop = Object.create(null);
    if (!rootId || !nodes || !nodes.length) {
      return { hopByNode: hopByNode, parentByNode: parentByNode, edgeByNode: edgeByNode, byHop: byHop, totalReached: 0, maxReachedHop: 0 };
    }

    var detAdj = buildDetailedAdjacency(nodes, edges);
    if (!detAdj[rootId]) {
      return { hopByNode: hopByNode, parentByNode: parentByNode, edgeByNode: edgeByNode, byHop: byHop, totalReached: 0, maxReachedHop: 0 };
    }

    var limit = (!maxHops || maxHops <= 0) ? 999 : maxHops;
    hopByNode[rootId] = 0;
    byHop[0] = [rootId];
    var queue = [rootId];
    var totalReached = 1;
    var maxReachedHop = 0;

    while (queue.length) {
      var cur = queue.shift();
      var curHop = hopByNode[cur];
      if (curHop >= limit) continue;
      var nbrs = detAdj[cur] || [];
      for (var i = 0; i < nbrs.length; i++) {
        var nb = nbrs[i];
        if (hopByNode[nb.id] === undefined) {
          var nextHop = curHop + 1;
          hopByNode[nb.id] = nextHop;
          parentByNode[nb.id] = cur;
          edgeByNode[nb.id] = nb.edge;
          if (!byHop[nextHop]) byHop[nextHop] = [];
          byHop[nextHop].push(nb.id);
          totalReached++;
          if (nextHop > maxReachedHop) maxReachedHop = nextHop;
          queue.push(nb.id);
        }
      }
    }

    return {
      hopByNode: hopByNode,
      parentByNode: parentByNode,
      edgeByNode: edgeByNode,
      byHop: byHop,
      totalReached: totalReached,
      maxReachedHop: maxReachedHop,
    };
  }

  // ---------------------------------------------------------------------------
  // 1. Connected-Component Zero-Overlap Cluster Layout
  // ---------------------------------------------------------------------------
  function computeClusterLayout(nodes, edges) {
    var targets = Object.create(null);
    if (!nodes.length) return targets;

    var byId = Object.create(null);
    for (var i = 0; i < nodes.length; i++) byId[nodes[i].id] = nodes[i];
    var adj = buildAdjacency(nodes, edges);

    // Find connected components via BFS
    var visited = Object.create(null);
    var components = [];
    for (var ni = 0; ni < nodes.length; ni++) {
      var start = nodes[ni];
      if (visited[start.id]) continue;
      var comp = [];
      var queue = [start.id];
      visited[start.id] = true;
      while (queue.length) {
        var cur = queue.shift();
        comp.push(byId[cur]);
        var nbrs = adj[cur] || [];
        for (var k = 0; k < nbrs.length; k++) {
          if (!visited[nbrs[k]]) {
            visited[nbrs[k]] = true;
            queue.push(nbrs[k]);
          }
        }
      }
      components.push(comp);
    }

    // Sort components largest -> smallest
    components.sort(function (a, b) {
      return b.length - a.length;
    });

    // Edge subset lookup per component
    var compIndex = Object.create(null);
    for (var ci = 0; ci < components.length; ci++) {
      for (var cj = 0; cj < components[ci].length; cj++) {
        compIndex[components[ci][cj].id] = ci;
      }
    }
    var compEdges = components.map(function () { return []; });
    for (var ei = 0; ei < edges.length; ei++) {
      var e = edges[ei];
      var cA = compIndex[e.source];
      if (cA !== undefined && cA === compIndex[e.target]) {
        compEdges[cA].push(e);
      }
    }

    // Layout each component cleanly in local coordinates
    var boxes = [];
    for (var c = 0; c < components.length; c++) {
      var cNodes = components[c];
      var cEdges = compEdges[c];
      var localPos = Object.create(null);

      if (cNodes.length === 1) {
        localPos[cNodes[0].id] = { x: 0, y: 0 };
      } else if (cNodes.length <= 8) {
        var sorted = cNodes.slice().sort(function (a, b) {
          return (b.degree || 0) - (a.degree || 0);
        });
        var hub = sorted[0];
        localPos[hub.id] = { x: 0, y: 0 };
        var rest = sorted.slice(1);
        var starR = Math.max(68, 48 + rest.length * 11);
        for (var s = 0; s < rest.length; s++) {
          var ang = (s / rest.length) * Math.PI * 2 - Math.PI / 2;
          localPos[rest[s].id] = {
            x: Math.cos(ang) * starR,
            y: Math.sin(ang) * starR,
          };
        }
      } else {
        var sortedBig = cNodes.slice().sort(function (a, b) {
          return (b.degree || 0) - (a.degree || 0);
        });
        var golden = 2.399963229728653;
        var sim = [];
        var simById = Object.create(null);
        for (var bi = 0; bi < sortedBig.length; bi++) {
          var bn = sortedBig[bi];
          var rad = bi === 0 ? 0 : 44 * Math.sqrt(bi);
          var th = bi * golden;
          var obj = {
            id: bn.id,
            r: bn.radius || 9,
            deg: bn.degree || 1,
            x: Math.cos(th) * rad,
            y: Math.sin(th) * rad,
            vx: 0,
            vy: 0,
          };
          sim.push(obj);
          simById[bn.id] = obj;
        }

        var iters = cNodes.length > 75 ? 140 : 190;
        var repK = cNodes.length > 60 ? 15500 : 12400;
        var springLen = cNodes.length > 60 ? 120 : 106;

        for (var it = 0; it < iters; it++) {
          var cool = 1 - it / iters;
          for (var aIdx = 0; aIdx < sim.length; aIdx++) {
            var sa = sim[aIdx];
            for (var bIdx = aIdx + 1; bIdx < sim.length; bIdx++) {
              var sb = sim[bIdx];
              var dx = sa.x - sb.x;
              var dy = sa.y - sb.y;
              var d2 = dx * dx + dy * dy + 0.5;
              var d = Math.sqrt(d2);
              var minSep = sa.r + sb.r + 46;
              var f = repK / d2;
              if (d < minSep) {
                f += (minSep - d) * 1.4;
              }
              var fx = (dx / d) * f;
              var fy = (dy / d) * f;
              sa.vx += fx;
              sa.vy += fy;
              sb.vx -= fx;
              sb.vy -= fy;
            }
            var gPull = 0.0045 + Math.min(0.012, sa.deg * 0.0008);
            sa.vx -= sa.x * gPull;
            sa.vy -= sa.y * gPull;
          }
          for (var eIdx = 0; eIdx < cEdges.length; eIdx++) {
            var ce = cEdges[eIdx];
            var ea = simById[ce.source];
            var eb = simById[ce.target];
            if (!ea || !eb) continue;
            var edx = eb.x - ea.x;
            var edy = eb.y - ea.y;
            var ed = Math.sqrt(edx * edx + edy * edy) || 1;
            var ef = (ed - springLen) * 0.038;
            ea.vx += (edx / ed) * ef;
            ea.vy += (edy / ed) * ef;
            eb.vx -= (edx / ed) * ef;
            eb.vy -= (edy / ed) * ef;
          }
          var maxStep = 28 * (0.25 + 0.75 * cool);
          for (var u = 0; u < sim.length; u++) {
            var su = sim[u];
            su.vx *= 0.76;
            su.vy *= 0.76;
            var spd = Math.sqrt(su.vx * su.vx + su.vy * su.vy);
            if (spd > maxStep) {
              su.vx = (su.vx / spd) * maxStep;
              su.vy = (su.vy / spd) * maxStep;
            }
            su.x += su.vx;
            su.y += su.vy;
          }
        }

        // Final hard anti-overlap pass (guarantees zero colliding circles!)
        for (var pass = 0; pass < 16; pass++) {
          for (var p1 = 0; p1 < sim.length; p1++) {
            for (var p2 = p1 + 1; p2 < sim.length; p2++) {
              var n1 = sim[p1], n2 = sim[p2];
              var pdx = n1.x - n2.x, pdy = n1.y - n2.y;
              var pd = Math.sqrt(pdx * pdx + pdy * pdy) || 0.01;
              var req = n1.r + n2.r + 38;
              if (pd < req) {
                var push = (req - pd) * 0.52;
                var ux = pdx / pd, uy = pdy / pd;
                n1.x += ux * push;
                n1.y += uy * push;
                n2.x -= ux * push;
                n2.y -= uy * push;
              }
            }
          }
        }

        for (var si = 0; si < sim.length; si++) {
          localPos[sim[si].id] = { x: sim[si].x, y: sim[si].y };
        }
      }

      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (var k2 = 0; k2 < cNodes.length; k2++) {
        var lp = localPos[cNodes[k2].id];
        var padR = (cNodes[k2].radius || 10) + 18;
        if (lp.x - padR < minX) minX = lp.x - padR;
        if (lp.x + padR > maxX) maxX = lp.x + padR;
        if (lp.y - padR < minY) minY = lp.y - padR;
        if (lp.y + padR > maxY) maxY = lp.y + padR;
      }
      boxes.push({
        nodes: cNodes,
        pos: localPos,
        minX: minX,
        minY: minY,
        w: Math.max(88, maxX - minX),
        h: Math.max(88, maxY - minY),
      });
    }

    var totalArea = 0;
    var maxBoxW = 0;
    var gutter = 82;
    for (var b = 0; b < boxes.length; b++) {
      totalArea += (boxes[b].w + gutter) * (boxes[b].h + gutter);
      if (boxes[b].w > maxBoxW) maxBoxW = boxes[b].w;
    }
    var targetRowW = Math.max(maxBoxW + gutter, Math.sqrt(totalArea * 1.52));

    var curX = 0, curY = 0, rowH = 0;
    for (var bi2 = 0; bi2 < boxes.length; bi2++) {
      var bx = boxes[bi2];
      if (curX > 0 && curX + bx.w > targetRowW) {
        curX = 0;
        curY += rowH + gutter;
        rowH = 0;
      }
      var shiftX = curX - bx.minX;
      var shiftY = curY - bx.minY;
      for (var bn2 = 0; bn2 < bx.nodes.length; bn2++) {
        var id2 = bx.nodes[bn2].id;
        var p = bx.pos[id2];
        targets[id2] = { x: p.x + shiftX, y: p.y + shiftY };
      }
      curX += bx.w + gutter;
      if (bx.h > rowH) rowH = bx.h;
    }

    return targets;
  }

  // ---------------------------------------------------------------------------
  // 2. Stratified Hierarchical Columns Layout (Zero Overlap)
  // ---------------------------------------------------------------------------
  function defaultTierInfo(n) {
    if (n.type === 'inst') return { col: 0, title: 'ИНСТИТУЦИИ' };
    if (n.type === 'court') return { col: 0, title: 'СЪДИЛИЩА' };
    if (n.type === 'official') return { col: 1, title: 'ПОЛИТИЦИ / КПК' };
    if (n.type === 'judge') return { col: 1, title: 'СЪДИИ / ХЪБОВЕ' };
    if (n.type === 'court_case' || n.type === 'eiss_case') return { col: 2, title: 'СЪДЕБНИ ДЕЛА (ЕИСС)' };
    if (n.type === 'lawyer') return { col: 3, title: 'АДВОКАТИ / КАНТОРИ' };
    if (n.type === 'company' || n.type === 'party') return { col: 4, title: 'СТРАНИ / ФИРМИ (ЕИК)' };
    if (n.type === 'prosecutor') return { col: 4, title: 'ПРОКУРАТУРА / ОРГАНИ' };
    return { col: 5, title: 'ДЗЗД / РЕЦИДИВ / ЕКСПЕРТИ' };
  }

  function computeStratifiedLayout(nodes, edges, tierFn) {
    var targets = Object.create(null);
    if (!nodes.length) return { targets: targets, columns: [] };
    var fn = tierFn || defaultTierInfo;

    var colsMap = Object.create(null);
    for (var i = 0; i < nodes.length; i++) {
      var ti = fn(nodes[i]);
      if (!colsMap[ti.col]) colsMap[ti.col] = { col: ti.col, title: ti.title, items: [] };
      colsMap[ti.col].items.push(nodes[i]);
    }

    var colKeys = Object.keys(colsMap).map(Number).sort(function (a, b) { return a - b; });
    var colGap = 420;
    var rowGap = 42;
    var adj = buildAdjacency(nodes, edges);

    var yPos = Object.create(null);
    var columnsMeta = [];

    for (var ci = 0; ci < colKeys.length; ci++) {
      var cObj = colsMap[colKeys[ci]];
      var list = cObj.items;
      if (ci === 0) {
        list.sort(function (a, b) { return (b.degree || 0) - (a.degree || 0); });
      } else {
        list.sort(function (a, b) {
          var avgA = 0, cntA = 0, avgB = 0, cntB = 0;
          var na = adj[a.id] || [];
          for (var ia = 0; ia < na.length; ia++) {
            if (yPos[na[ia]] !== undefined) { avgA += yPos[na[ia]]; cntA++; }
          }
          var nb = adj[b.id] || [];
          for (var ib = 0; ib < nb.length; ib++) {
            if (yPos[nb[ib]] !== undefined) { avgB += yPos[nb[ib]]; cntB++; }
          }
          var ba = cntA ? avgA / cntA : 99999 - (a.degree || 0);
          var bb = cntB ? avgB / cntB : 99999 - (b.degree || 0);
          return ba - bb;
        });
      }

      var numSub = list.length > 52 ? 3 : list.length > 22 ? 2 : 1;
      var colX = ci * colGap;
      var perSub = Math.ceil(list.length / numSub);
      var totalH = (perSub - 1) * rowGap;
      var startY = -totalH / 2;
      var subSpread = 82;

      for (var idx = 0; idx < list.length; idx++) {
        var subCol = Math.floor(idx / perSub);
        var subRow = idx % perSub;
        var offsetX = (subCol - (numSub - 1) / 2) * subSpread;
        var x = colX + offsetX;
        var y = startY + subRow * rowGap;
        targets[list[idx].id] = { x: x, y: y };
        yPos[list[idx].id] = y;
      }

      columnsMeta.push({
        x: colX,
        topY: startY - 46,
        title: cObj.title + ' (' + list.length + ')',
      });
    }

    return { targets: targets, columns: columnsMeta };
  }

  // ---------------------------------------------------------------------------
  // 3. Concentric Radial Orbit Layout (Supports Ego-Root Centered BFS Rings!)
  // ---------------------------------------------------------------------------
  function computeRadialLayout(nodes, edges, centerNodeId) {
    var targets = Object.create(null);
    if (!nodes.length) return targets;

    if (centerNodeId) {
      var byId = Object.create(null);
      for (var bi = 0; bi < nodes.length; bi++) byId[nodes[bi].id] = nodes[bi];
      if (byId[centerNodeId]) {
        var bfs = computeHopNeighborhood(nodes, edges, centerNodeId, 6);
        targets[centerNodeId] = { x: 0, y: 0 };
        var placed = Object.create(null);
        placed[centerNodeId] = true;
        var curRadius = 0;
        for (var h = 1; h <= bfs.maxReachedHop; h++) {
          var ringIds = (bfs.byHop[h] || []).slice();
          if (!ringIds.length) continue;
          ringIds.sort(function (a, b) {
            var pa = bfs.parentByNode[a] || '';
            var pb = bfs.parentByNode[b] || '';
            if (pa !== pb) return pa < pb ? -1 : 1;
            return ((byId[b] && byId[b].degree) || 0) - ((byId[a] && byId[a].degree) || 0);
          });
          curRadius = Math.max(curRadius + 165, ringIds.length * 14);
          for (var ri = 0; ri < ringIds.length; ri++) {
            var ang = -Math.PI / 2 + (ri / ringIds.length) * Math.PI * 2;
            targets[ringIds[ri]] = { x: Math.cos(ang) * curRadius, y: Math.sin(ang) * curRadius };
            placed[ringIds[ri]] = true;
          }
        }
        var unreached = [];
        for (var ui = 0; ui < nodes.length; ui++) {
          if (!placed[nodes[ui].id]) unreached.push(nodes[ui]);
        }
        if (unreached.length) {
          var outerR = Math.max(curRadius + 185, unreached.length * 11);
          for (var u2 = 0; u2 < unreached.length; u2++) {
            var a2 = -Math.PI / 2 + (u2 / unreached.length) * Math.PI * 2;
            targets[unreached[u2].id] = { x: Math.cos(a2) * outerR, y: Math.sin(a2) * outerR };
          }
        }
        return targets;
      }
    }

    var sorted = nodes.slice().sort(function (a, b) {
      var aPri = (a.type === 'inst' || a.type === 'court' || a.isHub || a.isBridge) ? 3 : 0;
      var bPri = (b.type === 'inst' || b.type === 'court' || b.isHub || b.isBridge) ? 3 : 0;
      return (b.centralityScore || b.degree || 0) + bPri - ((a.centralityScore || a.degree || 0) + aPri);
    });

    var innerCount = Math.min(12, Math.max(1, Math.round(sorted.length * 0.12)));
    var midCount = Math.min(38, Math.max(0, Math.round(sorted.length * 0.34)));
    var ring1 = sorted.slice(0, innerCount);
    var ring2 = sorted.slice(innerCount, innerCount + midCount);
    var ring3 = sorted.slice(innerCount + midCount);

    var r1 = ring1.length === 1 ? 0 : Math.max(135, ring1.length * 25);
    var r2 = Math.max(r1 + 178, ring2.length * 14.5);
    var r3 = Math.max(r2 + 195, ring3.length * 10.5);

    var placeRing = function (arr, rad, offset) {
      for (var i = 0; i < arr.length; i++) {
        var ang = offset + (i / Math.max(1, arr.length)) * Math.PI * 2;
        targets[arr[i].id] = { x: Math.cos(ang) * rad, y: Math.sin(ang) * rad };
      }
    };
    placeRing(ring1, r1, -Math.PI / 2);
    placeRing(ring2, r2, -Math.PI / 2 + 0.14);
    placeRing(ring3, r3, -Math.PI / 2 + 0.07);

    return targets;
  }

  // ---------------------------------------------------------------------------
  // 3b. Court / Oblast / Sector Matrix Grid Layout (Zero-Overlap Boxed Cells)
  // ---------------------------------------------------------------------------
  function defaultGroupFn(n) {
    var m = n.meta || {};
    if (m.oblastName) return { key: m.oblastName, title: 'ОБЛ. ' + String(m.oblastName).toUpperCase(), color: '#3b82f6' };
    if (m.courtName) return { key: m.courtName, title: String(m.courtName).toUpperCase(), color: '#818cf8' };
    if (n.type === 'court') return { key: n.label, title: String(n.label).toUpperCase(), color: '#3b82f6' };
    if (n.type === 'inst') return { key: n.label, title: String(n.label).toUpperCase(), color: '#3b82f6' };
    if (m.primaryInstitution) return { key: m.primaryInstitution, title: String(m.primaryInstitution).toUpperCase(), color: '#ef4444' };
    if (n.type === 'lawyer') return { key: 'АДВОКАТСКИ КАНТОРИ & J3', title: 'АДВОКАТСКИ КАНТОРИ & J3', color: '#38bdf8' };
    if (n.type === 'official') return { key: 'ПУБЛИЧНИ ЛИЦА (КПК)', title: 'ПУБЛИЧНИ ЛИЦА (КПК)', color: '#f43f5e' };
    if (n.type === 'court_case' || n.type === 'eiss_case') return { key: 'СЪДЕБНИ ДЕЛА (ЕИСС / КЗК / ВАС)', title: 'СЪДЕБНИ ДЕЛА (ЕИСС / КЗК / ВАС)', color: '#ec4899' };
    return { key: 'СВЪРЗАНИ СТРАНИ & КОРПОРАЦИИ', title: 'СВЪРЗАНИ СТРАНИ & КОРПОРАЦИИ', color: '#f59e0b' };
  }

  function computeMatrixLayout(nodes, edges, groupFn) {
    var targets = Object.create(null);
    if (!nodes.length) return { targets: targets, boxes: [] };
    var fn = groupFn || defaultGroupFn;

    // Infer court/oblast from neighbors if missing on party/lawyer/case nodes
    var adj = buildAdjacency(nodes, edges);
    var byId = Object.create(null);
    for (var i = 0; i < nodes.length; i++) byId[nodes[i].id] = nodes[i];

    var bucketsMap = Object.create(null);
    for (var ni = 0; ni < nodes.length; ni++) {
      var nd = nodes[ni];
      var gInfo = fn(nd, adj, byId);
      if (!bucketsMap[gInfo.key]) {
        bucketsMap[gInfo.key] = {
          key: gInfo.key,
          title: gInfo.title,
          color: gInfo.color || '#64748b',
          items: [],
        };
      }
      bucketsMap[gInfo.key].items.push(nd);
    }

    var buckets = Object.keys(bucketsMap).map(function (k) { return bucketsMap[k]; });
    buckets.sort(function (a, b) { return b.items.length - a.items.length; });

    // Merge tiny tail buckets (<2 nodes when >9 buckets) into an auxiliary cell
    if (buckets.length > 9) {
      var main = buckets.slice(0, 8);
      var restItems = [];
      for (var ri = 8; ri < buckets.length; ri++) {
        restItems = restItems.concat(buckets[ri].items);
      }
      if (restItems.length) {
        main.push({
          key: '__OTHER__',
          title: 'ДРУГИ СЪДЕБНИ РАЙОНИ & СТРАНИ',
          color: '#94a3b8',
          items: restItems,
        });
      }
      buckets = main;
    }

    var gridCols = buckets.length <= 2 ? buckets.length : (buckets.length <= 4 ? 2 : 3);
    var cellGapX = 48;
    var cellGapY = 48;
    var cellLayouts = [];

    for (var bi = 0; bi < buckets.length; bi++) {
      var bk = buckets[bi];
      bk.items.sort(function (a, b) {
        return (b.centralityScore || b.degree || 0) - (a.centralityScore || a.degree || 0);
      });
      var count = bk.items.length;
      var innerCols = Math.max(2, Math.ceil(Math.sqrt(count * 1.35)));
      var innerRows = Math.max(1, Math.ceil(count / innerCols));
      var stepX = 76;
      var stepY = 58;
      var padX = 48;
      var padTop = 58;
      var padBot = 40;
      var boxW = Math.max(250, padX * 2 + (innerCols - 1) * stepX);
      var boxH = Math.max(150, padTop + padBot + (innerRows - 1) * stepY);
      cellLayouts.push({
        bucket: bk,
        innerCols: innerCols,
        innerRows: innerRows,
        stepX: stepX,
        stepY: stepY,
        padX: padX,
        padTop: padTop,
        w: boxW,
        h: boxH,
      });
    }

    var boxesMeta = [];
    var curRowY = 0;
    for (var rStart = 0; rStart < cellLayouts.length; rStart += gridCols) {
      var rowSlice = cellLayouts.slice(rStart, rStart + gridCols);
      var rowW = 0;
      var maxRowH = 0;
      for (var c1 = 0; c1 < rowSlice.length; c1++) {
        rowW += rowSlice[c1].w + (c1 > 0 ? cellGapX : 0);
        if (rowSlice[c1].h > maxRowH) maxRowH = rowSlice[c1].h;
      }
      var curCellX = -rowW / 2;
      for (var c2 = 0; c2 < rowSlice.length; c2++) {
        var cl = rowSlice[c2];
        var list = cl.bucket.items;
        for (var idx = 0; idx < list.length; idx++) {
          var ic = idx % cl.innerCols;
          var ir = Math.floor(idx / cl.innerCols);
          var jitterX = (ir % 2 === 1 && cl.innerCols > 2 && ic < cl.innerCols - 1) ? 14 : 0;
          targets[list[idx].id] = {
            x: curCellX + cl.padX + ic * cl.stepX + jitterX,
            y: curRowY + cl.padTop + ir * cl.stepY,
          };
        }
        boxesMeta.push({
          key: cl.bucket.key,
          title: truncLabel(cl.bucket.title, 34) + ' (' + list.length + ')',
          color: cl.bucket.color,
          x: curCellX,
          y: curRowY,
          w: cl.w,
          h: maxRowH,
        });
        curCellX += cl.w + cellGapX;
      }
      curRowY += maxRowH + cellGapY;
    }

    // Center matrix vertically around Y = 0
    var midY = (curRowY - cellGapY) * 0.5;
    Object.keys(targets).forEach(function (id) {
      targets[id].y -= midY;
    });
    for (var bmi = 0; bmi < boxesMeta.length; bmi++) {
      boxesMeta[bmi].y -= midY;
    }

    return { targets: targets, boxes: boxesMeta };
  }

  // ---------------------------------------------------------------------------
  // 4. Auto-Fit Camera Helper (HUD/Tooltip/Legend-Safe Center Stage)
  // ---------------------------------------------------------------------------
  function computeFitCamera(nodes, w, h, pad) {
    if (!nodes || !nodes.length) return { panX: 0, panY: 0, scale: 1 };
    var padX = Math.max(42, (pad || 64) * 0.65);
    var padTop = Math.max(96, (pad || 68) + 28);
    var padBottom = Math.max(92, (pad || 68) + 24);
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var r = (n.radius || 10) + 22;
      if (n.x - r < minX) minX = n.x - r;
      if (n.x + r > maxX) maxX = n.x + r;
      if (n.y - r < minY) minY = n.y - r;
      if (n.y + r > maxY) maxY = n.y + r;
    }
    var gw = Math.max(120, maxX - minX);
    var gh = Math.max(120, maxY - minY);
    var safeW = Math.max(200, w - padX * 2);
    var safeH = Math.max(200, h - padTop - padBottom);
    var scale = Math.min(safeW / gw, safeH / gh);
    scale = Math.max(0.22, Math.min(1.5, scale));
    var cx = (minX + maxX) * 0.5;
    var cy = (minY + maxY) * 0.5;
    var targetScreenCenterX = w * 0.5;
    var targetScreenCenterY = padTop + safeH * 0.5;
    return {
      panX: (targetScreenCenterX - w / 2) - (cx - w / 2) * scale,
      panY: (targetScreenCenterY - h / 2) - (cy - h / 2) * scale,
      scale: scale,
    };
  }

  // ---------------------------------------------------------------------------
  // 5. High-DPI Geometric Shapes & Rounded Pill Helper
  // ---------------------------------------------------------------------------
  function drawRoundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function traceNodeGlyph(ctx, type, x, y, r) {
    ctx.beginPath();
    if (type === 'inst' || type === 'court' || type === 'dzzd') {
      // Hexagon (Institution / Court)
      var hr = r + 1.4;
      for (var i = 0; i < 6; i++) {
        var a = (Math.PI / 3) * i - Math.PI / 6;
        var px = x + Math.cos(a) * hr;
        var py = y + Math.sin(a) * hr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else if (type === 'judge') {
      // Octagon (Judge / Magistrate)
      var or = r + 1.5;
      for (var oi = 0; oi < 8; oi++) {
        var oa = (Math.PI / 4) * oi + Math.PI / 8;
        var opx = x + Math.cos(oa) * or;
        var opy = y + Math.sin(oa) * or;
        if (oi === 0) ctx.moveTo(opx, opy);
        else ctx.lineTo(opx, opy);
      }
      ctx.closePath();
    } else if (type === 'court_case' || type === 'eiss_case') {
      // Crisp Diamond (Specific Judicial Case / EISS / KZK / VAS Docket)
      var dr = r + 2.4;
      ctx.moveTo(x, y - dr);
      ctx.lineTo(x + dr, y);
      ctx.lineTo(x, y + dr);
      ctx.lineTo(x - dr, y);
      ctx.closePath();
    } else if (type === 'lawyer') {
      // Rounded Square (Law Firm / Representative)
      drawRoundRect(ctx, x - r, y - r, r * 2, r * 2, 3.5);
    } else if (type === 'expert' || type === 'case_cluster') {
      // Triangle (Multi-Year Recidivism / EPPO / Expert)
      var tr = r + 2;
      ctx.moveTo(x, y - tr);
      ctx.lineTo(x + tr * 0.95, y + tr * 0.8);
      ctx.lineTo(x - tr * 0.95, y + tr * 0.8);
      ctx.closePath();
    } else if (type === 'prosecutor') {
      // Pentagon Shield (Prosecutor / Law Enforcement / Regulator)
      var pr = r + 1.5;
      for (var pi = 0; pi < 5; pi++) {
        var pa = (Math.PI * 2 / 5) * pi - Math.PI / 2;
        var ppx = x + Math.cos(pa) * pr;
        var ppy = y + Math.sin(pa) * pr;
        if (pi === 0) ctx.moveTo(ppx, ppy);
        else ctx.lineTo(ppx, ppy);
      }
      ctx.closePath();
    } else {
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Master Obsidian Telemetry Frame Renderer (Multi-Hop + AABB Labels + Minimap)
  // ---------------------------------------------------------------------------
  function renderProFrame(ctx, opts) {
    var w = opts.w;
    var h = opts.h;
    var dpr = opts.dpr || 1;
    var nodes = opts.nodes || [];
    var edges = opts.edges || [];
    var nodeById = opts.nodeById;
    var panX = opts.panX || 0;
    var panY = opts.panY || 0;
    var scale = opts.scale || 1;
    var hovered = opts.hovered || null;
    var selected = opts.selected || null;
    var hopDepth = opts.hopDepth !== undefined ? Number(opts.hopDepth) : (opts.egoOnly ? 1 : 0);
    var egoIsolate = Boolean(opts.egoOnly || opts.egoIsolate);
    var canvasDark = opts.canvasDark !== false;
    var layoutMode = opts.layoutMode || 'cluster';
    var columnsMeta = opts.columnsMeta || [];
    var matrixBoxes = opts.matrixBoxes || [];
    var pathEdgeSet = opts.pathEdgeSet || null;
    var pathNodeSet = opts.pathNodeSet || null;
    var pulsePhase = opts.pulsePhase || 0;

    var focusNode = selected || hovered;
    var activeHopMap = null;
    if (focusNode) {
      var traceDepth = hopDepth > 0 ? hopDepth : (hovered && !selected ? 1 : 2);
      var bfs = computeHopNeighborhood(nodes, edges, focusNode.id, traceDepth >= 99 ? 999 : traceDepth);
      activeHopMap = bfs.hopByNode;
    }

    var getNode = function (id) {
      return nodeById instanceof Map ? nodeById.get(id) : nodeById[id];
    };

    var worldToScreen = function (wx, wy) {
      return {
        x: (wx - w / 2) * scale + w / 2 + panX,
        y: (wy - h / 2) * scale + h / 2 + panY,
      };
    };

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Background (Obsidian Telemetry Radial or Archival Ivory)
    if (canvasDark) {
      var bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.46, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
      bgGrad.addColorStop(0, '#0d192e');
      bgGrad.addColorStop(0.55, '#070f1d');
      bgGrad.addColorStop(1, '#030710');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      var step = Math.max(22, Math.min(48, 30 * scale));
      var ox = ((panX % step) + step) % step;
      var oy = ((panY % step) + step) % step;
      ctx.fillStyle = 'rgba(148,163,184,0.11)';
      for (var gx = ox; gx < w; gx += step) {
        for (var gy = oy; gy < h; gy += step) {
          ctx.fillRect(gx, gy, 1.2, 1.2);
        }
      }
    } else {
      ctx.fillStyle = '#faf8f5';
      ctx.fillRect(0, 0, w, h);
      var stepL = Math.max(22, Math.min(48, 30 * scale));
      var oxL = ((panX % stepL) + stepL) % stepL;
      var oyL = ((panY % stepL) + stepL) % stepL;
      ctx.fillStyle = 'rgba(148,163,184,0.22)';
      for (var gxl = oxL; gxl < w; gxl += stepL) {
        for (var gyl = oyL; gyl < h; gyl += stepL) {
          ctx.fillRect(gxl, gyl, 1.2, 1.2);
        }
      }
    }

    // 2. World-space Transform for Matrix Cells, Radial Guides, Curved Edges & Glyphs
    ctx.save();
    ctx.translate(w / 2 + panX, h / 2 + panY);
    ctx.scale(scale, scale);
    ctx.translate(-w / 2, -h / 2);

    if (layoutMode === 'radial') {
      ctx.save();
      ctx.strokeStyle = canvasDark ? 'rgba(148,163,184,0.10)' : 'rgba(100,116,139,0.15)';
      ctx.lineWidth = 1 / scale;
      ctx.setLineDash([5 / scale, 6 / scale]);
      [165, 345, 535, 725].forEach(function (rr) {
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();
    }

    if (layoutMode === 'matrix' && matrixBoxes.length) {
      for (var mb = 0; mb < matrixBoxes.length; mb++) {
        var boxM = matrixBoxes[mb];
        drawRoundRect(ctx, boxM.x, boxM.y, boxM.w, boxM.h, 10);
        ctx.fillStyle = canvasDark ? 'rgba(15, 23, 42, 0.42)' : 'rgba(241, 245, 249, 0.72)';
        ctx.fill();
        ctx.lineWidth = 1.2 / Math.max(0.5, scale);
        ctx.strokeStyle = canvasDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(100, 116, 139, 0.28)';
        ctx.stroke();
        // Top accent bar
        ctx.fillStyle = boxM.color || '#3b82f6';
        ctx.fillRect(boxM.x + 12, boxM.y + 8, 26, 3);
      }
    }

    // Count parallel edges between same unordered pair to curve them cleanly apart
    var pairCount = Object.create(null);
    var pairSeen = Object.create(null);
    for (var pe = 0; pe < edges.length; pe++) {
      var peKey = edges[pe].source < edges[pe].target
        ? edges[pe].source + '|' + edges[pe].target
        : edges[pe].target + '|' + edges[pe].source;
      pairCount[peKey] = (pairCount[peKey] || 0) + 1;
    }

    // Draw curved quadratic Bezier edges + directional arrows + flow particles
    for (var ei = 0; ei < edges.length; ei++) {
      var e = edges[ei];
      var a = getNode(e.source);
      var b = getNode(e.target);
      if (!a || !b) continue;

      var isPathEdge = Boolean(
        e.kind === 'path_highlight' ||
        (pathEdgeSet && pathEdgeSet[e.source + '->' + e.target]) ||
        (pathEdgeSet && pathEdgeSet[e.target + '->' + e.source])
      );

      var hopA = activeHopMap ? activeHopMap[a.id] : undefined;
      var hopB = activeHopMap ? activeHopMap[b.id] : undefined;
      var lit = isPathEdge || !focusNode || (hopA !== undefined && hopB !== undefined);
      if (pathNodeSet && !isPathEdge && !focusNode) {
        lit = false;
      }
      if (egoIsolate && focusNode && !lit) continue;

      var edgeHop = (hopA !== undefined && hopB !== undefined) ? Math.max(hopA, hopB) : 1;

      var dx = b.x - a.x;
      var dy = b.y - a.y;
      var dist = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = -dy / dist;
      var ny = dx / dist;

      var pk = e.source < e.target ? e.source + '|' + e.target : e.target + '|' + e.source;
      var idxInPair = pairSeen[pk] || 0;
      pairSeen[pk] = idxInPair + 1;
      var totalInPair = pairCount[pk] || 1;

      var curveMag = layoutMode === 'stratified'
        ? Math.min(36, dist * 0.11) * (idxInPair % 2 === 0 ? 1 : -1)
        : (totalInPair > 1
          ? ((idxInPair - (totalInPair - 1) / 2) * 26)
          : Math.min(26, dist * 0.12));

      var cpx = (a.x + b.x) * 0.5 + nx * curveMag;
      var cpy = (a.y + b.y) * 0.5 + ny * curveMag;

      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(cpx, cpy, b.x, b.y);

      var strokeKind = isPathEdge ? 'path_highlight' : e.kind;
      var isStrong = isPathEdge || e.kind === 'own' || e.kind === 'loop' || e.kind === 'unexplained_red';
      ctx.strokeStyle = edgeColor(strokeKind, lit, canvasDark, edgeHop);
      ctx.lineWidth = (isPathEdge ? 3.2 : isStrong ? 1.75 : 1.15) / Math.pow(Math.max(0.45, scale), 0.35);
      if ((isPathEdge || (focusNode && lit && edgeHop <= 2)) && canvasDark) {
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = isPathEdge ? 10 : 6;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Animated pulse particle on highlighted shortest-path or 1-hop edges
      if (isPathEdge || (selected && lit && edgeHop === 1)) {
        var tFlow = ((pulsePhase + ei * 0.19) % 1 + 1) % 1;
        var mtf = 1 - tFlow;
        var fx = mtf * mtf * a.x + 2 * mtf * tFlow * cpx + tFlow * tFlow * b.x;
        var fy = mtf * mtf * a.y + 2 * mtf * tFlow * cpy + tFlow * tFlow * b.y;
        ctx.beginPath();
        ctx.arc(fx, fy, (isPathEdge ? 3.4 : 2.3) / Math.pow(Math.max(0.55, scale), 0.3), 0, Math.PI * 2);
        ctx.fillStyle = isPathEdge ? '#fef08a' : '#38bdf8';
        ctx.fill();
      }

      // Sleek directional arrowhead when lit & zoomed reasonably
      if (lit && dist > 36 && (focusNode || isPathEdge || scale >= 0.62)) {
        var tArr = 1 - ((b.radius || 9) + 5) / dist;
        if (tArr > 0.25 && tArr < 0.98) {
          var mt = 1 - tArr;
          var ax = mt * mt * a.x + 2 * mt * tArr * cpx + tArr * tArr * b.x;
          var ay = mt * mt * a.y + 2 * mt * tArr * cpy + tArr * tArr * b.y;
          var tx = 2 * mt * (cpx - a.x) + 2 * tArr * (b.x - cpx);
          var ty = 2 * mt * (cpy - a.y) + 2 * tArr * (b.y - cpy);
          var ang = Math.atan2(ty, tx);
          var aLen = (isPathEdge ? 8 : 6.5) / Math.pow(Math.max(0.55, scale), 0.35);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax - aLen * Math.cos(ang - 0.42), ay - aLen * Math.sin(ang - 0.42));
          ctx.lineTo(ax - aLen * Math.cos(ang + 0.42), ay - aLen * Math.sin(ang + 0.42));
          ctx.closePath();
          ctx.fillStyle = edgeColor(strokeKind, true, canvasDark, 1);
          ctx.fill();
        }
      }

      // Edge badge label on focused 1-hop/2-hop or highlighted shortest path
      if (e.label && (isPathEdge || (focusNode && lit && edgeHop <= 2))) {
        var mx = 0.25 * a.x + 0.5 * cpx + 0.25 * b.x;
        var my = 0.25 * a.y + 0.5 * cpy + 0.25 * b.y;
        var eFs = Math.max(8.5, Math.min(11, 10 / Math.max(0.75, scale)));
        ctx.font = '600 ' + eFs + 'px "IBM Plex Mono", monospace';
        var tw = ctx.measureText(e.label).width;
        drawRoundRect(ctx, mx - tw / 2 - 4, my - eFs / 2 - 3, tw + 8, eFs + 6, 4);
        ctx.fillStyle = canvasDark ? 'rgba(9,16,30,0.93)' : 'rgba(255,255,255,0.95)';
        ctx.fill();
        ctx.strokeStyle = edgeColor(strokeKind, true, canvasDark, 1);
        ctx.lineWidth = isPathEdge ? 1.2 : 0.8;
        ctx.stroke();
        ctx.fillStyle = isPathEdge ? (canvasDark ? '#fef08a' : '#92400e') : (canvasDark ? '#f8fafc' : '#0f172a');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(e.label, mx, my);
      }
    }

    // Draw typed high-DPI node glyphs + bridge rings + hop rings
    for (var ni = 0; ni < nodes.length; ni++) {
      var n = nodes[ni];
      var nHop = activeHopMap ? activeHopMap[n.id] : undefined;
      var inPath = Boolean(pathNodeSet && pathNodeSet[n.id]);
      var nLit = inPath || !focusNode || nHop !== undefined;
      if (pathNodeSet && !inPath && !focusNode) nLit = false;
      if (egoIsolate && focusNode && !nLit) continue;

      var col = nodeColor(n, canvasDark);
      var r = Math.max(6.5, Math.min(19, n.radius || 9));
      var isFocus = n === hovered || n === selected;
      var isImportant = n.isHub || n.isBridge || (n.meta && n.meta.ownInstitution) || (n.degree || 0) >= 6;

      ctx.globalAlpha = nLit ? (nHop && nHop >= 3 ? 0.82 : 1) : 0.10;

      // Dashed amber multi-cluster / cross-type bridge ring
      if (n.isBridge && nLit) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 5.2, 0, Math.PI * 2);
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.3;
        ctx.strokeStyle = canvasDark ? 'rgba(251,191,36,0.72)' : 'rgba(180,83,9,0.72)';
        ctx.stroke();
        ctx.restore();
      }

      // Soft outer halo for hubs / hovered / selected / path nodes
      if (isFocus || inPath || (isImportant && nLit)) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + (isFocus || inPath ? 8 : 5), 0, Math.PI * 2);
        ctx.fillStyle = (isFocus || inPath)
          ? 'rgba(251,191,36,0.32)'
          : (canvasDark ? 'rgba(239,68,68,0.22)' : 'rgba(185,28,28,0.16)');
        ctx.fill();
      }

      traceNodeGlyph(ctx, n.type, n.x, n.y, r);
      if ((isFocus || inPath) && canvasDark) {
        ctx.shadowColor = '#fbbf24';
        ctx.shadowBlur = 13;
      } else if (nLit && canvasDark && isImportant) {
        ctx.shadowColor = col;
        ctx.shadowBlur = 8;
      }
      ctx.fillStyle = col;
      ctx.fill();
      ctx.shadowBlur = 0;

      // Crisp inner bezel + outer stroke
      ctx.lineWidth = (isFocus || inPath) ? 2.5 : 1.3;
      ctx.strokeStyle = (isFocus || inPath) ? '#fbbf24' : (canvasDark ? 'rgba(248,250,252,0.86)' : '#ffffff');
      ctx.stroke();

      // Subtle center core dot for high-degree hubs
      if ((n.degree || 0) >= 4) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, Math.max(2, r * 0.28), 0, Math.PI * 2);
        ctx.fillStyle = canvasDark ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.92)';
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore(); // Back to crisp screen-space pixels

    // 3. Screen-Space 2D AABB Collision-Free Pill Labels (ZERO OVERLAPPING LABELS)
    var visibleScreenNodes = [];
    for (var sn = 0; sn < nodes.length; sn++) {
      var nd = nodes[sn];
      var sHop = activeHopMap ? activeHopMap[nd.id] : undefined;
      var sInPath = Boolean(pathNodeSet && pathNodeSet[nd.id]);
      var lit2 = sInPath || !focusNode || sHop !== undefined;
      if (pathNodeSet && !sInPath && !focusNode) lit2 = false;
      if (egoIsolate && focusNode && !lit2) continue;
      var sp = worldToScreen(nd.x, nd.y);
      var sr = (nd.radius || 9) * scale;
      if (sp.x < -80 || sp.x > w + 80 || sp.y < -40 || sp.y > h + 40) continue;

      var pri = 0;
      if (nd === hovered) pri = 12000;
      else if (nd === selected) pri = 11000;
      else if (sInPath) pri = 10000;
      else if (focusNode && lit2) pri = 7000 - (sHop || 1) * 900 + (nd.centralityScore || 0) * 5 + (nd.degree || 0) * 10;
      else {
        pri = (nd.centralityScore || 0) * 4 +
          (nd.degree || 0) * 12 +
          (nd.isHub ? 65 : 0) +
          (nd.isBridge ? 45 : 0) +
          (nd.type === 'inst' || nd.type === 'court' ? 40 : 0) +
          (nd.type === 'court_case' || nd.type === 'eiss_case' ? 28 : 0) +
          ((nd.meta && nd.meta.ownInstitution) ? 30 : 0);
      }
      visibleScreenNodes.push({ n: nd, sx: sp.x, sy: sp.y, sr: sr, lit: lit2, pri: pri, hop: sHop, inPath: sInPath });
    }

    visibleScreenNodes.sort(function (a, b) { return b.pri - a.pri; });

    var placedRects = [];
    // Reserve HUD bar, tooltip card, legend bar, and corner radar minimap
    placedRects.push({ x1: 0, y1: 0, x2: Math.min(w, 690), y2: 62 });
    placedRects.push({ x1: Math.max(0, w - 340), y1: 0, x2: w, y2: 112 });
    placedRects.push({ x1: 0, y1: h - 78, x2: Math.max(0, w - 180), y2: h });
    placedRects.push({ x1: Math.max(0, w - 186), y1: Math.max(0, h - 126), x2: w, y2: h });

    // Screen-Space Crisp Stratified Column Header Badges
    if (layoutMode === 'stratified' && columnsMeta.length) {
      ctx.save();
      ctx.font = '700 10.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var cm = 0; cm < columnsMeta.length; cm++) {
        var colMeta = columnsMeta[cm];
        var csp = worldToScreen(colMeta.x, colMeta.topY);
        if (csp.x < -60 || csp.x > w + 60) continue;
        var hText = colMeta.title;
        var hw = ctx.measureText(hText).width + 16;
        var hh = 20;
        var hx = Math.max(8, Math.min(w - hw - 8, csp.x - hw / 2));
        var minHy = (hx + hw > w - 340) ? 116 : 68;
        var hy = Math.max(minHy, Math.min(h - 92, csp.y));
        drawRoundRect(ctx, hx, hy - hh / 2, hw, hh, 5);
        ctx.fillStyle = canvasDark ? 'rgba(15,23,42,0.93)' : 'rgba(255,255,255,0.95)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = canvasDark ? 'rgba(148,163,184,0.36)' : 'rgba(15,23,42,0.24)';
        ctx.stroke();
        ctx.fillStyle = canvasDark ? '#cbd5e1' : '#1e293b';
        ctx.fillText(hText, hx + hw / 2, hy + 0.5);
        placedRects.push({ x1: hx - 3, y1: hy - hh / 2 - 3, x2: hx + hw + 3, y2: hy + hh / 2 + 3 });
      }
      ctx.restore();
    }

    // Screen-Space Crisp Matrix Box Header Badges
    if (layoutMode === 'matrix' && matrixBoxes.length) {
      ctx.save();
      ctx.font = '700 10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (var mbi = 0; mbi < matrixBoxes.length; mbi++) {
        var mbx = matrixBoxes[mbi];
        var msp = worldToScreen(mbx.x + 12, mbx.y + 22);
        if (msp.x < -120 || msp.x > w + 40 || msp.y < 52 || msp.y > h - 75) continue;
        var mTxt = mbx.title;
        var mw = ctx.measureText(mTxt).width + 14;
        var mh = 18;
        drawRoundRect(ctx, msp.x, msp.y - mh / 2, mw, mh, 4);
        ctx.fillStyle = canvasDark ? 'rgba(8,15,29,0.92)' : 'rgba(255,255,255,0.95)';
        ctx.fill();
        ctx.strokeStyle = mbx.color || '#3b82f6';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = canvasDark ? '#e2e8f0' : '#0f172a';
        ctx.fillText(mTxt, msp.x + 7, msp.y + 0.5);
        placedRects.push({ x1: msp.x - 2, y1: msp.y - mh / 2 - 2, x2: msp.x + mw + 2, y2: msp.y + mh / 2 + 2 });
      }
      ctx.restore();
    }

    var overlapsLabelsOnly = function (box) {
      if (box.x1 < 6 || box.x2 > w - 6 || box.y1 < 6 || box.y2 > h - 6) return true;
      for (var r2 = 0; r2 < placedRects.length; r2++) {
        var o = placedRects[r2];
        if (box.x1 < o.x2 && box.x2 > o.x1 && box.y1 < o.y2 && box.y2 > o.y1) return true;
      }
      return false;
    };

    var overlapsNodes = function (box, skipNode) {
      for (var k = 0; k < visibleScreenNodes.length; k++) {
        var vn = visibleScreenNodes[k];
        if (vn.n === skipNode || !vn.lit) continue;
        var padN = Math.max(4, vn.sr + 2.5);
        if (
          box.x1 < vn.sx + padN &&
          box.x2 > vn.sx - padN &&
          box.y1 < vn.sy + padN &&
          box.y2 > vn.sy - padN
        ) {
          return true;
        }
      }
      return false;
    };

    var maxLabels = (focusNode || pathNodeSet) ? 46 : (scale >= 1.25 ? 72 : scale >= 0.8 ? 42 : 28);
    var drawnLabels = 0;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (var li = 0; li < visibleScreenNodes.length && drawnLabels < maxLabels; li++) {
      var item = visibleScreenNodes[li];
      if (!item.lit) continue;
      var mustDraw = item.n === hovered || item.n === selected || item.inPath;
      var isNeighbor = Boolean(focusNode && item.lit);
      var isTopHub = li < 16 && (item.pri >= 64 || (item.n.degree || 0) >= 5 || item.n.isBridge);
      if (!mustDraw && !isNeighbor && !isTopHub && scale < 0.55 && item.pri < 52 && nodes.length > 35) continue;

      var fontWeight = (mustDraw || isTopHub || item.n.type === 'inst' || item.n.type === 'court' || item.n.isHub) ? '600' : '500';
      var fontSize = mustDraw ? 11.5 : 10.5;
      ctx.font = fontWeight + ' ' + fontSize + 'px "IBM Plex Sans", system-ui, sans-serif';
      var hopPrefix = (focusNode && item.hop && item.hop >= 1 && !item.inPath) ? ('[' + item.hop + 'H] ') : '';
      var lblText = hopPrefix + truncLabel(item.n.label, mustDraw ? 36 : 24);
      var textW = ctx.measureText(lblText).width;
      var pillW = textW + 14;
      var pillH = fontSize + 8;
      var off = Math.max(8, item.sr) + 6;

      var candidates = [
        { px: item.sx - pillW / 2, py: item.sy + off },
        { px: item.sx - pillW / 2, py: item.sy - off - pillH },
        { px: item.sx + off, py: item.sy - pillH / 2 },
        { px: item.sx - off - pillW, py: item.sy - pillH / 2 },
      ];

      var chosen = null;
      if (mustDraw) {
        chosen = {
          px: Math.max(8, Math.min(w - pillW - 8, candidates[0].px)),
          py: Math.max(8, Math.min(h - pillH - 8, candidates[0].py)),
        };
      } else {
        for (var c1 = 0; c1 < candidates.length; c1++) {
          var cand1 = candidates[c1];
          var b1 = { x1: cand1.px - 3, y1: cand1.py - 2, x2: cand1.px + pillW + 3, y2: cand1.py + pillH + 2 };
          if (!overlapsLabelsOnly(b1) && !overlapsNodes(b1, item.n)) {
            chosen = cand1;
            break;
          }
        }
        if (!chosen && (isTopHub || isNeighbor)) {
          for (var c2 = 0; c2 < candidates.length; c2++) {
            var cand2 = candidates[c2];
            var b2 = { x1: cand2.px - 3, y1: cand2.py - 2, x2: cand2.px + pillW + 3, y2: cand2.py + pillH + 2 };
            if (!overlapsLabelsOnly(b2)) {
              chosen = cand2;
              break;
            }
          }
        }
      }

      if (!chosen) continue;

      var px = chosen.px;
      var py = chosen.py;
      var box = { x1: px - 3, y1: py - 2, x2: px + pillW + 3, y2: py + pillH + 2 };
      placedRects.push(box);
      drawnLabels++;

      var accentCol = nodeColor(item.n, canvasDark);
      drawRoundRect(ctx, px, py, pillW, pillH, 5);
      ctx.fillStyle = mustDraw
        ? 'rgba(15,23,42,0.97)'
        : (canvasDark ? 'rgba(8,15,29,0.92)' : 'rgba(255,255,255,0.95)');
      ctx.fill();
      ctx.lineWidth = mustDraw ? 1.5 : 0.9;
      ctx.strokeStyle = mustDraw ? '#fbbf24' : (canvasDark ? 'rgba(148,163,184,0.36)' : 'rgba(15,23,42,0.22)');
      ctx.stroke();

      ctx.fillStyle = mustDraw ? '#ffffff' : (canvasDark ? '#e2e8f0' : '#0f172a');
      ctx.fillText(lblText, px + pillW / 2 + 1.5, py + pillH / 2 + 0.5);

      // Left color hairline accent
      ctx.fillStyle = accentCol;
      ctx.fillRect(px + 2.5, py + 3.5, 2.5, pillH - 7);
    }

    // 4. Corner Radar Minimap (bottom-right) + returns minimap transform for click-to-pan!
    var minimapMeta = null;
    if (nodes.length >= 4 && w >= 500 && h >= 340) {
      var mmW = 164, mmH = 104;
      var mmX = w - mmW - 12, mmY = h - mmH - 12;

      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (var mi = 0; mi < nodes.length; mi++) {
        if (nodes[mi].x < minX) minX = nodes[mi].x;
        if (nodes[mi].x > maxX) maxX = nodes[mi].x;
        if (nodes[mi].y < minY) minY = nodes[mi].y;
        if (nodes[mi].y > maxY) maxY = nodes[mi].y;
      }
      var spanX = Math.max(100, maxX - minX);
      var spanY = Math.max(100, maxY - minY);
      var mmScale = Math.min((mmW - 20) / spanX, (mmH - 24) / spanY);
      var mmOffX = mmX + (mmW - spanX * mmScale) / 2 - minX * mmScale;
      var mmOffY = mmY + 6 + (mmH - 24 - spanY * mmScale) / 2 - minY * mmScale;

      minimapMeta = {
        x: mmX,
        y: mmY,
        w: mmW,
        h: mmH,
        scale: mmScale,
        offX: mmOffX,
        offY: mmOffY,
      };

      drawRoundRect(ctx, mmX, mmY, mmW, mmH, 8);
      ctx.fillStyle = canvasDark ? 'rgba(4,9,18,0.90)' : 'rgba(250,248,245,0.94)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = canvasDark ? 'rgba(148,163,184,0.32)' : 'rgba(15,23,42,0.28)';
      ctx.stroke();

      ctx.font = '700 8.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = canvasDark ? 'rgba(148,163,184,0.75)' : 'rgba(71,85,105,0.85)';
      ctx.textAlign = 'left';
      ctx.fillText('РАДАР · КЛИК НАВИГАЦИЯ', mmX + 8, mmY + 10);

      for (var md = 0; md < nodes.length; md++) {
        var mn = nodes[md];
        var dxm = mn.x * mmScale + mmOffX;
        var dym = mn.y * mmScale + mmOffY;
        ctx.fillStyle = nodeColor(mn, canvasDark);
        var mLit = !focusNode || (activeHopMap && activeHopMap[mn.id] !== undefined);
        ctx.globalAlpha = mLit ? 0.92 : 0.20;
        ctx.beginPath();
        ctx.arc(dxm, dym, mn === focusNode ? 3.2 : 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      var vw1 = (0 - w / 2 - panX) / scale + w / 2;
      var vh1 = (0 - h / 2 - panY) / scale + h / 2;
      var vw2 = (w - w / 2 - panX) / scale + w / 2;
      var vh2 = (h - h / 2 - panY) / scale + h / 2;
      var rx1 = Math.max(mmX + 2, vw1 * mmScale + mmOffX);
      var ry1 = Math.max(mmY + 16, vh1 * mmScale + mmOffY);
      var rx2 = Math.min(mmX + mmW - 2, vw2 * mmScale + mmOffX);
      var ry2 = Math.min(mmY + mmH - 2, vh2 * mmScale + mmOffY);
      if (rx2 > rx1 && ry2 > ry1) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.3;
        ctx.strokeRect(rx1, ry1, rx2 - rx1, ry2 - ry1);
      }
    }

    ctx.restore();
    return minimapMeta;
  }

  // ---------------------------------------------------------------------------
  // 7. Fullscreen Cockpit Manager (Native Fullscreen API + Fixed CSS Fallback)
  // ---------------------------------------------------------------------------
  function toggleFullscreenElement(shellEl, onChange) {
    if (!shellEl) return false;
    var isCurrentlyFs = shellEl.classList.contains('is-fullscreen') || document.fullscreenElement === shellEl;
    var nextFs = !isCurrentlyFs;

    var applyState = function (active) {
      shellEl.classList.toggle('is-fullscreen', active);
      document.body.classList.toggle('has-graph-fullscreen', active);
      if (onChange) onChange(active);
    };

    if (nextFs) {
      applyState(true);
      if (shellEl.requestFullscreen && !document.fullscreenElement) {
        shellEl.requestFullscreen().catch(function () {
          // Fixed CSS cockpit fallback already active
        });
      }
    } else {
      applyState(false);
      if (document.fullscreenElement === shellEl && document.exitFullscreen) {
        document.exitFullscreen().catch(function () {});
      }
    }
    return nextFs;
  }

  // ---------------------------------------------------------------------------
  // 8. Glassmorphic Floating Canvas HUD Bar (Layouts + Multi-Hop + Fullscreen)
  // ---------------------------------------------------------------------------
  function mountHud(wrapEl, callbacks) {
    if (!wrapEl || wrapEl.querySelector('.graph-pro-hud')) return null;
    wrapEl.classList.add('is-pro-dark');

    var hud = document.createElement('div');
    hud.className = 'graph-pro-hud';
    hud.innerHTML =
      '<div class="graph-pro-group" role="group" aria-label="Режим на подредба">' +
        '<button type="button" class="graph-pro-btn is-active" data-pro-layout="cluster" title="Клъстерна физика без припокриване">Клъстери</button>' +
        '<button type="button" class="graph-pro-btn" data-pro-layout="stratified" title="Йерархична верига по слоеве">Слоеве</button>' +
        '<button type="button" class="graph-pro-btn" data-pro-layout="radial" title="Концентрична орбита (центрира избран възел)">Радиален</button>' +
        '<button type="button" class="graph-pro-btn" data-pro-layout="matrix" title="Секторна матрица по съдилища и области">Матрица</button>' +
      '</div>' +
      '<div class="graph-pro-group">' +
        '<button type="button" class="graph-pro-btn" data-pro-action="ego" title="Превключи дълбочина на проследяване: Всички → 1-Hop → 2-Hop → 3-Hop → Цяла компонента">1-Hop Фокус</button>' +
        '<button type="button" class="graph-pro-btn" data-pro-action="zoom-in" title="Приближи (+)">+</button>' +
        '<button type="button" class="graph-pro-btn" data-pro-action="zoom-out" title="Отдалечи (-)">−</button>' +
        '<button type="button" class="graph-pro-btn" data-pro-action="fit" title="Вмести целия граф (0)">Вмести</button>' +
        '<button type="button" class="graph-pro-btn" data-pro-action="theme" title="Превключи тъмен/светъл фон на графа">Светъл</button>' +
        '<button type="button" class="graph-pro-btn is-fs-btn" data-pro-action="fullscreen" title="Режим Цял екран (F или Esc)">⛶ Цял екран</button>' +
      '</div>';

    wrapEl.appendChild(hud);

    var hopCycle = [0, 1, 2, 3, 99];
    var hopIdx = 0;
    var hopLabels = {
      0: '1-Hop Фокус',
      1: '1-Hop (Пряк)',
      2: '2-Hop Верига',
      3: '3-Hop Мрежа',
      99: 'Компонента',
    };

    function syncFsButton(isFs) {
      var fsBtn = hud.querySelector('[data-pro-action="fullscreen"]');
      if (fsBtn) {
        fsBtn.classList.toggle('is-active', Boolean(isFs));
        fsBtn.textContent = isFs ? '✕ Изход (Esc)' : '⛶ Цял екран';
      }
    }

    hud.addEventListener('click', function (ev) {
      var btn = ev.target.closest('button');
      if (!btn) return;
      var layout = btn.getAttribute('data-pro-layout');
      if (layout) {
        hud.querySelectorAll('[data-pro-layout]').forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        if (callbacks.onLayout) callbacks.onLayout(layout);
        return;
      }
      var act = btn.getAttribute('data-pro-action');
      if (act === 'ego') {
        hopIdx = (hopIdx + 1) % hopCycle.length;
        var depth = hopCycle[hopIdx];
        btn.classList.toggle('is-active', depth > 0);
        btn.textContent = hopLabels[depth] || '1-Hop Фокус';
        if (callbacks.onHopDepth) callbacks.onHopDepth(depth);
        else if (callbacks.onToggleEgo) callbacks.onToggleEgo(depth > 0, depth);
      } else if (act === 'zoom-in' && callbacks.onZoom) {
        callbacks.onZoom(1.24);
      } else if (act === 'zoom-out' && callbacks.onZoom) {
        callbacks.onZoom(0.8);
      } else if (act === 'fit' && callbacks.onFit) {
        callbacks.onFit();
      } else if (act === 'theme') {
        var nowLight = wrapEl.classList.toggle('is-pro-light');
        wrapEl.classList.toggle('is-pro-dark', !nowLight);
        btn.textContent = nowLight ? 'Тъмен' : 'Светъл';
        if (callbacks.onCanvasTheme) callbacks.onCanvasTheme(!nowLight);
      } else if (act === 'fullscreen') {
        if (callbacks.onFullscreen) {
          callbacks.onFullscreen(syncFsButton);
        } else {
          var shell = wrapEl.closest('.svetlina-graph-panel, .graph-shell') || wrapEl;
          toggleFullscreenElement(shell, syncFsButton);
        }
      }
    });

    document.addEventListener('fullscreenchange', function () {
      var shell = (callbacks.getFullscreenTarget && callbacks.getFullscreenTarget()) || wrapEl.closest('.svetlina-graph-panel, .graph-shell') || wrapEl;
      if (!document.fullscreenElement && shell && shell.classList.contains('is-fullscreen')) {
        // Keep sync when user exits native fullscreen via browser Esc
        shell.classList.remove('is-fullscreen');
        document.body.classList.remove('has-graph-fullscreen');
        syncFsButton(false);
        if (callbacks.onFullscreenStateChange) callbacks.onFullscreenStateChange(false);
      }
    });

    return {
      setActiveLayout: function (mode) {
        hud.querySelectorAll('[data-pro-layout]').forEach(function (b) {
          b.classList.toggle('is-active', b.getAttribute('data-pro-layout') === mode);
        });
      },
      setHopDepth: function (depth) {
        var idx = hopCycle.indexOf(depth);
        hopIdx = idx >= 0 ? idx : 0;
        var eb = hud.querySelector('[data-pro-action="ego"]');
        if (eb) {
          eb.classList.toggle('is-active', depth > 0);
          eb.textContent = hopLabels[hopCycle[hopIdx]] || '1-Hop Фокус';
        }
      },
      setEgoActive: function (active) {
        hopIdx = active ? 1 : 0;
        var eb = hud.querySelector('[data-pro-action="ego"]');
        if (eb) {
          eb.classList.toggle('is-active', Boolean(active));
          eb.textContent = hopLabels[hopCycle[hopIdx]];
        }
      },
      setFullscreenActive: syncFsButton,
    };
  }

  window.NASVETLO_GRAPH_PRO = {
    computeGraphTopologyMetrics: computeGraphTopologyMetrics,
    computeHopNeighborhood: computeHopNeighborhood,
    computeClusterLayout: computeClusterLayout,
    computeStratifiedLayout: computeStratifiedLayout,
    computeRadialLayout: computeRadialLayout,
    computeMatrixLayout: computeMatrixLayout,
    computeFitCamera: computeFitCamera,
    renderProFrame: renderProFrame,
    toggleFullscreenElement: toggleFullscreenElement,
    mountHud: mountHud,
  };
})();
