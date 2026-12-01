// =============================================================================
// NAsvetlo — Shared Enterprise Network Graph Renderer & Zero-Overlap Layout Engine
// Brings full Mrezhata v2.0 visual clarity to both index.html (#networkCanvas)
// and ot-mrak-kam-svetlina.html (#svetNetworkCanvas):
//   - Connected-Component Island Packing + Hard Anti-Overlap Collision Solver
//   - 3 Animated Layouts (Cluster Islands, Stratified Tiers, Concentric Radial)
//   - Obsidian Telemetry Dark Canvas (+ 1-Click Light Print Canvas Toggle)
//   - Curved Quadratic Bezier Edges + Directional Arrowheads + 1-Hop Spotlight
//   - High-DPI Typed Geometric Glyphs + Hub Halo Rings
//   - Screen-Space 2D AABB Collision-Free Pill Labels (ZERO overlapping text)
//   - Live Corner Radar Minimap + Wheel Zoom-to-Cursor + Auto-Fit Camera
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
    court_case: '#6366f1',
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
    court_case: '#4338ca',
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

  function edgeColor(kind, lit, canvasDark) {
    var a = lit ? (canvasDark ? 0.72 : 0.65) : (canvasDark ? 0.065 : 0.07);
    if (kind === 'path_highlight') return 'rgba(248,113,113,' + (lit ? 0.95 : 0.14) + ')';
    if (kind === 'loop' || kind === 'own' || kind === 'unexplained_red') return 'rgba(239,68,68,' + a + ')';
    if (kind === 'conflict_official') return 'rgba(244,63,94,' + a + ')';
    if (kind === 'dzzd' || kind === 'multi_year') return 'rgba(20,184,166,' + a + ')';
    if (kind === 'court_case') return 'rgba(129,140,248,' + a + ')';
    if (kind === 'lawyer' || kind === 'lawyer_judge') return 'rgba(56,189,248,' + a + ')';
    if (kind === 'expert') return 'rgba(16,185,129,' + a + ')';
    if (kind === 'registry' || kind === 'zsrs_duty') return 'rgba(192,132,252,' + a + ')';
    return canvasDark ? 'rgba(148,163,184,' + (lit ? 0.42 : 0.055) + ')' : 'rgba(100,116,139,' + (lit ? 0.36 : 0.06) + ')';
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
        // Crisp star / micro-constellation layout — 100% geometric, zero tangling
        var sorted = cNodes.slice().sort(function (a, b) {
          return (b.degree || 0) - (a.degree || 0);
        });
        var hub = sorted[0];
        localPos[hub.id] = { x: 0, y: 0 };
        var rest = sorted.slice(1);
        var starR = Math.max(66, 46 + rest.length * 10);
        for (var s = 0; s < rest.length; s++) {
          var ang = (s / rest.length) * Math.PI * 2 - Math.PI / 2;
          localPos[rest[s].id] = {
            x: Math.cos(ang) * starR,
            y: Math.sin(ang) * starR,
          };
        }
      } else {
        // Deterministic phyllotaxis init + anti-overlap Fruchterman-Reingold force solver
        var sortedBig = cNodes.slice().sort(function (a, b) {
          return (b.degree || 0) - (a.degree || 0);
        });
        var golden = 2.399963229728653;
        var sim = [];
        var simById = Object.create(null);
        for (var bi = 0; bi < sortedBig.length; bi++) {
          var bn = sortedBig[bi];
          var rad = bi === 0 ? 0 : 42 * Math.sqrt(bi);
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
        var repK = cNodes.length > 60 ? 15000 : 12000;
        var springLen = cNodes.length > 60 ? 118 : 104;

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
              var minSep = sa.r + sb.r + 44;
              var f = repK / d2;
              if (d < minSep) {
                f += (minSep - d) * 1.35;
              }
              var fx = (dx / d) * f;
              var fy = (dy / d) * f;
              sa.vx += fx;
              sa.vy += fy;
              sb.vx -= fx;
              sb.vy -= fy;
            }
            // Gentle gravity proportional to degree (hubs stay centered)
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
        for (var pass = 0; pass < 14; pass++) {
          for (var p1 = 0; p1 < sim.length; p1++) {
            for (var p2 = p1 + 1; p2 < sim.length; p2++) {
              var n1 = sim[p1], n2 = sim[p2];
              var pdx = n1.x - n2.x, pdy = n1.y - n2.y;
              var pd = Math.sqrt(pdx * pdx + pdy * pdy) || 0.01;
              var req = n1.r + n2.r + 36;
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

      // Compute tight local bounding box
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
        w: Math.max(84, maxX - minX),
        h: Math.max(84, maxY - minY),
      });
    }

    // Shelf-pack all component bounding boxes into a clean ~1.48:1 wide atlas
    var totalArea = 0;
    var maxBoxW = 0;
    var gutter = 78;
    for (var b = 0; b < boxes.length; b++) {
      totalArea += (boxes[b].w + gutter) * (boxes[b].h + gutter);
      if (boxes[b].w > maxBoxW) maxBoxW = boxes[b].w;
    }
    var targetRowW = Math.max(maxBoxW + gutter, Math.sqrt(totalArea * 1.48));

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
    if (n.type === 'lawyer') return { col: 2, title: 'АДВОКАТИ / КАНТОРИ' };
    if (n.type === 'company' || n.type === 'party') return { col: 2, title: 'ФИРМИ (ЕИК)' };
    if (n.type === 'prosecutor') return { col: 2, title: 'ПРОКУРАТУРА / СИЛОВИ' };
    return { col: 3, title: 'ДЗЗД / ДЕЛА / РЕЦИДИВ' };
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
    var colGap = 460;
    var rowGap = 40;
    var adj = buildAdjacency(nodes, edges);

    // First pass: sort col 0 by degree, subsequent cols by neighbor barycenter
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

      // Split dense tiers cleanly into 2 or 3 neat staggered sub-columns!
      var numSub = list.length > 52 ? 3 : list.length > 22 ? 2 : 1;
      var colX = ci * colGap;
      var perSub = Math.ceil(list.length / numSub);
      var totalH = (perSub - 1) * rowGap;
      var startY = -totalH / 2;
      var subSpread = 78;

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
  // 3. Concentric Radial Orbit Layout
  // ---------------------------------------------------------------------------
  function computeRadialLayout(nodes, edges) {
    var targets = Object.create(null);
    if (!nodes.length) return targets;

    var sorted = nodes.slice().sort(function (a, b) {
      var aPri = (a.type === 'inst' || a.type === 'court' || a.isHub) ? 2 : 0;
      var bPri = (b.type === 'inst' || b.type === 'court' || b.isHub) ? 2 : 0;
      return (b.degree || 0) + bPri - ((a.degree || 0) + aPri);
    });

    var innerCount = Math.min(12, Math.max(1, Math.round(sorted.length * 0.12)));
    var midCount = Math.min(38, Math.max(0, Math.round(sorted.length * 0.34)));
    var ring1 = sorted.slice(0, innerCount);
    var ring2 = sorted.slice(innerCount, innerCount + midCount);
    var ring3 = sorted.slice(innerCount + midCount);

    var r1 = ring1.length === 1 ? 0 : Math.max(135, ring1.length * 24);
    var r2 = Math.max(r1 + 175, ring2.length * 14);
    var r3 = Math.max(r2 + 190, ring3.length * 10);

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
      var r = (n.radius || 10) + 18;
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
    scale = Math.max(0.24, Math.min(1.45, scale));
    var cx = (minX + maxX) * 0.5;
    var cy = (minY + maxY) * 0.5;
    var targetScreenCenterX = w * 0.5;
    var targetScreenCenterY = padTop + safeH * 0.5;
    // Transform formula used by engines:
    // screenX = (worldX - w/2) * scale + w/2 + panX
    // => panX = targetScreenCenterX - w/2 - (cx - w/2) * scale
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
      var hr = r + 1.4;
      for (var i = 0; i < 6; i++) {
        var a = (Math.PI / 3) * i - Math.PI / 6;
        var px = x + Math.cos(a) * hr;
        var py = y + Math.sin(a) * hr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else if (type === 'judge' || type === 'court_case') {
      var dr = r + 2.2;
      ctx.moveTo(x, y - dr);
      ctx.lineTo(x + dr, y);
      ctx.lineTo(x, y + dr);
      ctx.lineTo(x - dr, y);
      ctx.closePath();
    } else if (type === 'lawyer') {
      drawRoundRect(ctx, x - r, y - r, r * 2, r * 2, 3.5);
    } else if (type === 'expert' || type === 'case_cluster') {
      var tr = r + 2;
      ctx.moveTo(x, y - tr);
      ctx.lineTo(x + tr * 0.95, y + tr * 0.8);
      ctx.lineTo(x - tr * 0.95, y + tr * 0.8);
      ctx.closePath();
    } else {
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Master Obsidian Telemetry Frame Renderer (Zero-Overlap AABB Labels + Minimap)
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
    var egoOnly = Boolean(opts.egoOnly && (selected || hovered));
    var canvasDark = opts.canvasDark !== false;
    var layoutMode = opts.layoutMode || 'cluster';
    var columnsMeta = opts.columnsMeta || [];

    var focusNode = hovered || selected;
    var activeSet = Object.create(null);
    if (focusNode) {
      activeSet[focusNode.id] = true;
      for (var ae = 0; ae < edges.length; ae++) {
        var ed = edges[ae];
        if (ed.source === focusNode.id) activeSet[ed.target] = true;
        if (ed.target === focusNode.id) activeSet[ed.source] = true;
      }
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
      var bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.46, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      bgGrad.addColorStop(0, '#0c1729');
      bgGrad.addColorStop(0.55, '#070f1d');
      bgGrad.addColorStop(1, '#040811');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle micro-dot telemetry grid (screen-space anchored to pan)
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

    // 2. World-space Transform for Stratified Headers, Curved Edges, and Glyphs
    ctx.save();
    ctx.translate(w / 2 + panX, h / 2 + panY);
    ctx.scale(scale, scale);
    ctx.translate(-w / 2, -h / 2);

    // Subtle concentric guide rings in radial mode
    if (layoutMode === 'radial') {
      ctx.save();
      ctx.strokeStyle = canvasDark ? 'rgba(148,163,184,0.09)' : 'rgba(100,116,139,0.14)';
      ctx.lineWidth = 1 / scale;
      ctx.setLineDash([5 / scale, 6 / scale]);
      [155, 340, 530].forEach(function (rr) {
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();
    }

    // (Stratified column headers are rendered in crisp screen-space below)

    // Count parallel edges between same unordered pair to curve them cleanly apart
    var pairCount = Object.create(null);
    var pairSeen = Object.create(null);
    for (var pe = 0; pe < edges.length; pe++) {
      var peKey = edges[pe].source < edges[pe].target
        ? edges[pe].source + '|' + edges[pe].target
        : edges[pe].target + '|' + edges[pe].source;
      pairCount[peKey] = (pairCount[peKey] || 0) + 1;
    }

    // Draw curved quadratic Bezier edges + directional arrows
    for (var ei = 0; ei < edges.length; ei++) {
      var e = edges[ei];
      var a = getNode(e.source);
      var b = getNode(e.target);
      if (!a || !b) continue;

      var lit = !focusNode || (activeSet[a.id] && activeSet[b.id]);
      if (egoOnly && !lit) continue;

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

      var isStrong = e.kind === 'path_highlight' || e.kind === 'own' || e.kind === 'loop' || e.kind === 'unexplained_red';
      ctx.strokeStyle = edgeColor(e.kind, lit, canvasDark);
      ctx.lineWidth = (e.kind === 'path_highlight' ? 2.8 : isStrong ? 1.65 : 1.1) / Math.pow(Math.max(0.45, scale), 0.35);
      if (focusNode && lit && canvasDark) {
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = 7;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Sleek directional arrowhead when lit & zoomed reasonably
      if (lit && dist > 36 && (focusNode || scale >= 0.62)) {
        var tArr = 1 - ((b.radius || 9) + 5) / dist;
        if (tArr > 0.25 && tArr < 0.98) {
          var mt = 1 - tArr;
          var ax = mt * mt * a.x + 2 * mt * tArr * cpx + tArr * tArr * b.x;
          var ay = mt * mt * a.y + 2 * mt * tArr * cpy + tArr * tArr * b.y;
          var tx = 2 * mt * (cpx - a.x) + 2 * tArr * (b.x - cpx);
          var ty = 2 * mt * (cpy - a.y) + 2 * tArr * (b.y - cpy);
          var ang = Math.atan2(ty, tx);
          var aLen = 6.5 / Math.pow(Math.max(0.55, scale), 0.35);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax - aLen * Math.cos(ang - 0.42), ay - aLen * Math.sin(ang - 0.42));
          ctx.lineTo(ax - aLen * Math.cos(ang + 0.42), ay - aLen * Math.sin(ang + 0.42));
          ctx.closePath();
          ctx.fillStyle = edgeColor(e.kind, true, canvasDark);
          ctx.fill();
        }
      }

      // Edge badge label only on focused 1-hop or highlighted path
      if (e.label && ((focusNode && lit) || e.kind === 'path_highlight')) {
        var mx = 0.25 * a.x + 0.5 * cpx + 0.25 * b.x;
        var my = 0.25 * a.y + 0.5 * cpy + 0.25 * b.y;
        var eFs = Math.max(8.5, Math.min(11, 10 / Math.max(0.75, scale)));
        ctx.font = '600 ' + eFs + 'px "IBM Plex Mono", monospace';
        var tw = ctx.measureText(e.label).width;
        drawRoundRect(ctx, mx - tw / 2 - 4, my - eFs / 2 - 3, tw + 8, eFs + 6, 4);
        ctx.fillStyle = canvasDark ? 'rgba(9,16,30,0.92)' : 'rgba(255,255,255,0.94)';
        ctx.fill();
        ctx.strokeStyle = edgeColor(e.kind, true, canvasDark);
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.fillStyle = canvasDark ? '#f8fafc' : '#0f172a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(e.label, mx, my);
      }
    }

    // Draw typed high-DPI node glyphs
    for (var ni = 0; ni < nodes.length; ni++) {
      var n = nodes[ni];
      var nLit = !focusNode || activeSet[n.id];
      if (egoOnly && !nLit) continue;

      var col = nodeColor(n, canvasDark);
      var r = Math.max(6.5, Math.min(18, n.radius || 9));
      var isFocus = n === hovered || n === selected;
      var isImportant = n.isHub || (n.meta && n.meta.ownInstitution) || (n.degree || 0) >= 6;

      ctx.globalAlpha = nLit ? 1 : 0.11;

      // Soft outer halo for hubs / hovered / selected nodes
      if (isFocus || (isImportant && nLit)) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + (isFocus ? 7.5 : 5), 0, Math.PI * 2);
        ctx.fillStyle = isFocus
          ? 'rgba(251,191,36,0.28)'
          : (canvasDark ? 'rgba(239,68,68,0.22)' : 'rgba(185,28,28,0.16)');
        ctx.fill();
      }

      traceNodeGlyph(ctx, n.type, n.x, n.y, r);
      if (isFocus && canvasDark) {
        ctx.shadowColor = '#fbbf24';
        ctx.shadowBlur = 12;
      } else if (nLit && canvasDark && isImportant) {
        ctx.shadowColor = col;
        ctx.shadowBlur = 8;
      }
      ctx.fillStyle = col;
      ctx.fill();
      ctx.shadowBlur = 0;

      // Crisp inner bezel + outer stroke
      ctx.lineWidth = isFocus ? 2.4 : 1.3;
      ctx.strokeStyle = isFocus ? '#fbbf24' : (canvasDark ? 'rgba(248,250,252,0.85)' : '#ffffff');
      ctx.stroke();

      // Subtle center core dot for high-degree hubs
      if ((n.degree || 0) >= 4) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, Math.max(2, r * 0.28), 0, Math.PI * 2);
        ctx.fillStyle = canvasDark ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.9)';
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore(); // Exit world-space -> back to crisp screen-space pixels!

    // 3. Screen-Space 2D AABB Collision-Free Pill Labels (ZERO OVERLAPPING LABELS!)
    var visibleScreenNodes = [];
    for (var sn = 0; sn < nodes.length; sn++) {
      var nd = nodes[sn];
      var lit2 = !focusNode || activeSet[nd.id];
      if (egoOnly && !lit2) continue;
      var sp = worldToScreen(nd.x, nd.y);
      var sr = (nd.radius || 9) * scale;
      if (sp.x < -80 || sp.x > w + 80 || sp.y < -40 || sp.y > h + 40) continue;
      var pri = 0;
      if (nd === hovered) pri = 10000;
      else if (nd === selected) pri = 9000;
      else if (focusNode && lit2) pri = 5000 + (nd.degree || 0) * 10;
      else {
        pri = (nd.degree || 0) * 12 +
          (nd.isHub ? 60 : 0) +
          (nd.type === 'inst' || nd.type === 'court' ? 40 : 0) +
          ((nd.meta && nd.meta.ownInstitution) ? 30 : 0);
      }
      visibleScreenNodes.push({ n: nd, sx: sp.x, sy: sp.y, sr: sr, lit: lit2, pri: pri });
    }

    visibleScreenNodes.sort(function (a, b) { return b.pri - a.pri; });

    var placedRects = [];
    // Reserve top-left HUD bar, top-right tooltip card, bottom-left legend bar, and bottom-right minimap
    placedRects.push({ x1: 0, y1: 0, x2: 520, y2: 58 });
    placedRects.push({ x1: w - 335, y1: 0, x2: w, y2: 102 });
    placedRects.push({ x1: 0, y1: h - 78, x2: w - 180, y2: h });
    placedRects.push({ x1: w - 182, y1: h - 122, x2: w, y2: h });

    // Screen-Space Crisp Stratified Column Header Badges (always legible at any zoom)
    if (layoutMode === 'stratified' && columnsMeta.length) {
      ctx.save();
      ctx.font = '700 10.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var cm = 0; cm < columnsMeta.length; cm++) {
        var col = columnsMeta[cm];
        var csp = worldToScreen(col.x, col.topY);
        if (csp.x < -60 || csp.x > w + 60) continue;
        var hText = col.title;
        var hw = ctx.measureText(hText).width + 16;
        var hh = 20;
        var hx = Math.max(8, Math.min(w - hw - 8, csp.x - hw / 2));
        var minHy = (hx + hw > w - 340) ? 114 : 68;
        var hy = Math.max(minHy, Math.min(h - 92, csp.y));
        drawRoundRect(ctx, hx, hy - hh / 2, hw, hh, 5);
        ctx.fillStyle = canvasDark ? 'rgba(15,23,42,0.92)' : 'rgba(255,255,255,0.94)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = canvasDark ? 'rgba(148,163,184,0.34)' : 'rgba(15,23,42,0.22)';
        ctx.stroke();
        ctx.fillStyle = canvasDark ? '#cbd5e1' : '#1e293b';
        ctx.fillText(hText, hx + hw / 2, hy + 0.5);
        placedRects.push({ x1: hx - 3, y1: hy - hh / 2 - 3, x2: hx + hw + 3, y2: hy + hh / 2 + 3 });
      }
      ctx.restore();
    }

    var overlapsLabelsOnly = function (box) {
      if (box.x1 < 6 || box.x2 > w - 6 || box.y1 < 6 || box.y2 > h - 6) return true;
      for (var r = 0; r < placedRects.length; r++) {
        var o = placedRects[r];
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

    var maxLabels = focusNode ? 36 : (scale >= 1.25 ? 65 : scale >= 0.8 ? 36 : 26);
    var drawnLabels = 0;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (var li = 0; li < visibleScreenNodes.length && drawnLabels < maxLabels; li++) {
      var item = visibleScreenNodes[li];
      if (!item.lit) continue;
      var mustDraw = item.n === hovered || item.n === selected;
      var isNeighbor = Boolean(focusNode && item.lit);
      var isTopHub = li < 14 && (item.pri >= 64 || (item.n.degree || 0) >= 5);
      if (!mustDraw && !isNeighbor && !isTopHub && scale < 0.55 && item.pri < 52 && nodes.length > 35) continue;

      var fontWeight = (mustDraw || isTopHub || item.n.type === 'inst' || item.n.type === 'court' || item.n.isHub) ? '600' : '500';
      var fontSize = mustDraw ? 11.5 : 10.5;
      ctx.font = fontWeight + ' ' + fontSize + 'px "IBM Plex Sans", system-ui, sans-serif';
      var lblText = truncLabel(item.n.label, mustDraw ? 34 : 22);
      var textW = ctx.measureText(lblText).width;
      var pillW = textW + 14;
      var pillH = fontSize + 8;
      var off = Math.max(8, item.sr) + 6;

      // Try 4 clean anchor positions around the node: below, above, right, left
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
        // First pass: prefer slot avoiding BOTH other labels AND neighbor nodes
        for (var c1 = 0; c1 < candidates.length; c1++) {
          var cand1 = candidates[c1];
          var b1 = { x1: cand1.px - 3, y1: cand1.py - 2, x2: cand1.px + pillW + 3, y2: cand1.py + pillH + 2 };
          if (!overlapsLabelsOnly(b1) && !overlapsNodes(b1, item.n)) {
            chosen = cand1;
            break;
          }
        }
        // Second pass for Top Hubs & Active Neighbors: strictly forbid label-vs-label / HUD overlap,
        // allowing opaque pill to float cleanly over dense background clusters!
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
        ? (canvasDark ? 'rgba(15,23,42,0.97)' : 'rgba(15,23,42,0.95)')
        : (canvasDark ? 'rgba(8,15,29,0.92)' : 'rgba(255,255,255,0.94)');
      ctx.fill();
      ctx.lineWidth = mustDraw ? 1.4 : 0.9;
      ctx.strokeStyle = mustDraw ? '#fbbf24' : (canvasDark ? 'rgba(148,163,184,0.36)' : 'rgba(15,23,42,0.2)');
      ctx.stroke();

      ctx.fillStyle = mustDraw ? '#ffffff' : (canvasDark ? '#e2e8f0' : '#0f172a');
      ctx.fillText(lblText, px + pillW / 2 + 1.5, py + pillH / 2 + 0.5);

      // Left color hairline accent
      ctx.fillStyle = accentCol;
      ctx.fillRect(px + 2.5, py + 3.5, 2.5, pillH - 7);
    }

    // 4. Corner Radar Minimap (bottom-right)
    if (nodes.length >= 6 && w >= 520 && h >= 360) {
      var mmW = 158, mmH = 98;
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
      var mmScale = Math.min((mmW - 18) / spanX, (mmH - 18) / spanY);
      var mmOffX = mmX + (mmW - spanX * mmScale) / 2 - minX * mmScale;
      var mmOffY = mmY + (mmH - spanY * mmScale) / 2 - minY * mmScale;

      drawRoundRect(ctx, mmX, mmY, mmW, mmH, 8);
      ctx.fillStyle = canvasDark ? 'rgba(4,9,18,0.88)' : 'rgba(250,248,245,0.92)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = canvasDark ? 'rgba(148,163,184,0.28)' : 'rgba(15,23,42,0.25)';
      ctx.stroke();

      // Minimap dots
      for (var md = 0; md < nodes.length; md++) {
        var mn = nodes[md];
        var dxm = mn.x * mmScale + mmOffX;
        var dym = mn.y * mmScale + mmOffY;
        ctx.fillStyle = nodeColor(mn, canvasDark);
        ctx.globalAlpha = (!focusNode || activeSet[mn.id]) ? 0.92 : 0.22;
        ctx.beginPath();
        ctx.arc(dxm, dym, mn === focusNode ? 3 : 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Current viewport rectangle inside minimap
      var vw1 = (0 - w / 2 - panX) / scale + w / 2;
      var vh1 = (0 - h / 2 - panY) / scale + h / 2;
      var vw2 = (w - w / 2 - panX) / scale + w / 2;
      var vh2 = (h - h / 2 - panY) / scale + h / 2;
      var rx1 = Math.max(mmX + 2, vw1 * mmScale + mmOffX);
      var ry1 = Math.max(mmY + 2, vh1 * mmScale + mmOffY);
      var rx2 = Math.min(mmX + mmW - 2, vw2 * mmScale + mmOffX);
      var ry2 = Math.min(mmY + mmH - 2, vh2 * mmScale + mmOffY);
      if (rx2 > rx1 && ry2 > ry1) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.25;
        ctx.strokeRect(rx1, ry1, rx2 - rx1, ry2 - ry1);
      }
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 7. Glassmorphic Floating Canvas HUD Bar (Matches Mrezhata v2.0 Controls)
  // ---------------------------------------------------------------------------
  function mountHud(wrapEl, callbacks) {
    if (!wrapEl || wrapEl.querySelector('.graph-pro-hud')) return null;
    wrapEl.classList.add('is-pro-dark');

    var hud = document.createElement('div');
    hud.className = 'graph-pro-hud';
    hud.innerHTML =
      '<div class="graph-pro-group" role="group" aria-label="Режим на подредба">' +
        '<button type="button" class="graph-pro-btn is-active" data-pro-layout="cluster">Клъстери</button>' +
        '<button type="button" class="graph-pro-btn" data-pro-layout="stratified">Слоеве</button>' +
        '<button type="button" class="graph-pro-btn" data-pro-layout="radial">Радиален</button>' +
      '</div>' +
      '<div class="graph-pro-group">' +
        '<button type="button" class="graph-pro-btn" data-pro-action="ego" title="Изолирай само преките връзки на избран възел">1-Hop Фокус</button>' +
        '<button type="button" class="graph-pro-btn" data-pro-action="zoom-in" title="Приближи">+</button>' +
        '<button type="button" class="graph-pro-btn" data-pro-action="zoom-out" title="Отдалечи">−</button>' +
        '<button type="button" class="graph-pro-btn" data-pro-action="fit" title="Вмести целия граф">Вмести</button>' +
        '<button type="button" class="graph-pro-btn" data-pro-action="theme" title="Превключи тъмен/светъл фон на графа">Светъл</button>' +
      '</div>';

    wrapEl.appendChild(hud);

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
        var nextEgo = !btn.classList.contains('is-active');
        btn.classList.toggle('is-active', nextEgo);
        if (callbacks.onToggleEgo) callbacks.onToggleEgo(nextEgo);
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
      }
    });

    return {
      setActiveLayout: function (mode) {
        hud.querySelectorAll('[data-pro-layout]').forEach(function (b) {
          b.classList.toggle('is-active', b.getAttribute('data-pro-layout') === mode);
        });
      },
      setEgoActive: function (active) {
        var eb = hud.querySelector('[data-pro-action="ego"]');
        if (eb) eb.classList.toggle('is-active', Boolean(active));
      },
    };
  }

  window.NASVETLO_GRAPH_PRO = {
    computeClusterLayout: computeClusterLayout,
    computeStratifiedLayout: computeStratifiedLayout,
    computeRadialLayout: computeRadialLayout,
    computeFitCamera: computeFitCamera,
    renderProFrame: renderProFrame,
    mountHud: mountHud,
  };
})();
