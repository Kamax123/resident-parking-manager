/**
 * Renders the interactive 29-bay residential courtyard map SVG matching the site plan.
 * House-front spots use apartment codes (e.g. D6, B2, A1-1/A1-2); courtyard island bays use numbers (22–29).
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = text;
  return node;
}

export function renderYardMap(container, { layout, spotStates, selectedSpotId, currentApt, zoom = 1, labels = {}, onSelectSpot }) {
  container.innerHTML = '';

  const rockLabel = labels.rock || 'AVOKALLIO';
  const play1Label = labels.play1 || 'LEIKKI';
  const play2Label = labels.play2 || 'OLESKELU';
  const techLabel = labels.tech || 'TEKN';

  const svg = el('svg', {
    viewBox: layout.viewBox || '68 38 756 962',
    class: 'yard-svg',
    role: 'img',
  });

  if (zoom > 1) {
    svg.style.width = `${Math.round(zoom * 100)}%`;
    svg.style.maxHeight = 'none';
  }

  // 1. Soft outer property parcel matching the curved site plan
  svg.appendChild(
    el('path', {
      d: 'M 318 68 L 620 42 Q 748 270 818 595 Q 725 895 452 994 Q 158 948 76 675 Q 64 568 88 470 L 222 458 L 328 360 Z',
      fill: '#eef3ea',
      stroke: '#cbd5c0',
      'stroke-width': '2',
    })
  );

  // 2. Preserved bedrock outcrop
  svg.appendChild(
    el('path', {
      d: 'M 222 458 L 328 360 L 352 465 L 288 474 Z',
      fill: '#d5dce2',
      stroke: '#94a3b8',
      'stroke-width': '1.6',
    })
  );
  svg.appendChild(
    el(
      'text',
      {
        x: '295',
        y: '442',
        'text-anchor': 'middle',
        'font-size': '10',
        'font-weight': '700',
        fill: '#475569',
        'letter-spacing': '0.04em',
      },
      rockLabel
    )
  );

  // 3. Courtyard paved driveway loop (connecting south entry around central island)
  svg.appendChild(
    el('path', {
      d: 'M 426 986 L 474 986 L 520 842 Q 618 740 644 585 Q 635 415 516 322 Q 418 282 350 326 L 354 468 L 286 484 L 274 716 Q 318 825 434 868 Z',
      fill: '#e8edf2',
      stroke: '#cbd5e1',
      'stroke-width': '1.5',
    })
  );

  // 4. Playground / lounge area
  svg.appendChild(
    el('rect', {
      x: '316',
      y: '472',
      width: '72',
      height: '46',
      rx: '8',
      fill: '#f5efe2',
      stroke: '#d6cbb5',
      'stroke-width': '1.3',
    })
  );
  svg.appendChild(
    el(
      'text',
      { x: '352', y: '492', 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '700', fill: '#6b5e4c' },
      play1Label
    )
  );
  svg.appendChild(
    el(
      'text',
      { x: '352', y: '505', 'text-anchor': 'middle', 'font-size': '8.5', 'font-weight': '600', fill: '#7c6f5b' },
      play2Label
    )
  );

  // 5. Central landscaped green island (between west & east driveway loops)
  svg.appendChild(
    el('path', {
      d: 'M 384 402 Q 422 396 446 436 Q 504 548 486 672 Q 470 732 436 746 Q 402 706 392 612 Q 382 512 384 402 Z',
      fill: '#cfe1bc',
      stroke: '#99b87c',
      'stroke-width': '1.6',
    })
  );

  // 6. Technical / storage shed near south entrance
  svg.appendChild(
    el('rect', {
      x: '468',
      y: '904',
      width: '40',
      height: '58',
      rx: '4',
      transform: 'rotate(11 488 933)',
      fill: '#7c8b99',
      stroke: '#475569',
      'stroke-width': '1.2',
    })
  );
  svg.appendChild(
    el(
      'text',
      {
        x: '488',
        y: '936',
        'text-anchor': 'middle',
        'font-size': '8.5',
        'font-weight': '700',
        fill: '#f8fafc',
      },
      techLabel
    )
  );

  // 7. Buildings (A1 – K19)
  for (const b of layout.buildings) {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const isMyBuilding = b.units.includes(currentApt);

    const g = el('g', {
      transform: `rotate(${b.rot} ${cx} ${cy})`,
    });

    g.appendChild(
      el('rect', {
        x: b.x,
        y: b.y,
        width: b.w,
        height: b.h,
        rx: '8',
        fill: isMyBuilding ? '#475569' : '#64748b',
        stroke: isMyBuilding ? '#0d9488' : '#475569',
        'stroke-width': isMyBuilding ? '2.5' : '1.4',
      })
    );

    if (b.units.length === 2) {
      // Duplex dividing line
      g.appendChild(
        el('line', {
          x1: b.x,
          y1: cy,
          x2: b.x + b.w,
          y2: cy,
          stroke: 'rgba(255,255,255,0.32)',
          'stroke-width': '1.2',
        })
      );
      const y1 = b.y + b.h * 0.27;
      const y2 = b.y + b.h * 0.76;
      // Keep labels upright by counter-rotating text around its own center
      g.appendChild(
        el(
          'text',
          {
            x: cx,
            y: y1,
            'text-anchor': 'middle',
            'dominant-baseline': 'middle',
            transform: `rotate(${-b.rot} ${cx} ${y1})`,
            'font-size': '15',
            'font-weight': '800',
            fill: b.units[0] === currentApt ? '#99f6e4' : '#ffffff',
          },
          b.units[0]
        )
      );
      g.appendChild(
        el(
          'text',
          {
            x: cx,
            y: y2,
            'text-anchor': 'middle',
            'dominant-baseline': 'middle',
            transform: `rotate(${-b.rot} ${cx} ${y2})`,
            'font-size': '15',
            'font-weight': '800',
            fill: b.units[1] === currentApt ? '#99f6e4' : '#ffffff',
          },
          b.units[1]
        )
      );
    } else {
      g.appendChild(
        el(
          'text',
          {
            x: cx,
            y: cy,
            'text-anchor': 'middle',
            'dominant-baseline': 'middle',
            transform: `rotate(${-b.rot} ${cx} ${cy})`,
            'font-size': '16',
            'font-weight': '800',
            fill: b.units[0] === currentApt ? '#99f6e4' : '#ffffff',
          },
          b.units[0]
        )
      );
    }
    svg.appendChild(g);
  }

  // 8. Soft landscaping trees (drawn beneath bays so bay numbers are always 100% unobstructed)
  for (const t of layout.trees) {
    const tg = el('g', { opacity: '0.88' });
    tg.appendChild(el('circle', { cx: t.cx + 2, cy: t.cy + 2, r: t.r, fill: 'rgba(15,23,42,0.06)' }));
    tg.appendChild(
      el('circle', {
        cx: t.cx,
        cy: t.cy,
        r: t.r,
        fill: '#8db373',
        stroke: '#698e52',
        'stroke-width': '1.2',
      })
    );
    tg.appendChild(
      el('circle', {
        cx: (t.cx - t.r * 0.22).toFixed(1),
        cy: (t.cy - t.r * 0.22).toFixed(1),
        r: (t.r * 0.55).toFixed(1),
        fill: '#a6ca8d',
        opacity: '0.7',
      })
    );
    svg.appendChild(tg);
  }

  // 9. All 29 clickable parking bays (AP1–AP29)
  for (const spot of layout.spots) {
    const st = spotStates?.[spot.id]?.state || 'closed';
    const isSelected = spot.id === selectedSpotId;

    let fill = '#f1f5f9';
    let stroke = '#64748b';
    let ink = '#1e293b';

    if (st === 'free') {
      fill = isSelected ? '#99f6e4' : '#d1fae5';
      stroke = isSelected ? '#0f766e' : '#059669';
      ink = '#064e3b';
    } else if (st === 'taken') {
      fill = '#fee2e2';
      stroke = isSelected ? '#991b1b' : '#ef4444';
      ink = '#991b1b';
    } else if (isSelected) {
      fill = '#e2e8f0';
      stroke = '#0d9488';
      ink = '#0f172a';
    }

    const bayW = spot.label.length >= 4 ? 58 : 50;
    const bayH = 31;

    const g = el('g', {
      class: 'bay-group',
      tabindex: '0',
      role: 'button',
      'data-spot-id': spot.id,
      'aria-label': `${spot.label} (${st})`,
      transform: `translate(${spot.cx}, ${spot.cy}) rotate(${spot.rot})`,
    });

    if (isSelected) {
      g.appendChild(
        el('rect', {
          x: -(bayW / 2) - 4.5,
          y: -(bayH / 2) - 4.5,
          width: bayW + 9,
          height: bayH + 9,
          rx: '10',
          fill: 'rgba(13, 148, 136, 0.14)',
          stroke: '#0d9488',
          'stroke-width': '3.5',
        })
      );
    }

    g.appendChild(
      el('rect', {
        class: 'bay-rect',
        x: -(bayW / 2),
        y: -(bayH / 2),
        width: bayW,
        height: bayH,
        rx: '7',
        fill,
        stroke,
        'stroke-width': isSelected ? '2.4' : '1.8',
      })
    );

    // Subtle status dot or car glyph + upright readable label
    const labelGroup = el('g', {
      transform: `rotate(${-spot.rot})`,
    });

    if (st === 'taken') {
      const carG = el('g', { transform: `translate(${-bayW * 0.27}, 0) scale(0.42)` });
      carG.appendChild(el('path', { d: 'M-11 2 L-8 -5 Q-7 -7 -4 -7 L4 -7 Q7 -7 8 -5 L11 2 Z', fill: '#b91c1c' }));
      carG.appendChild(el('rect', { x: '-12', y: '1', width: '24', height: '7', rx: '2.5', fill: '#b91c1c' }));
      labelGroup.appendChild(carG);

      labelGroup.appendChild(
        el(
          'text',
          {
            x: '7',
            y: '0.8',
            'text-anchor': 'middle',
            'dominant-baseline': 'middle',
            'font-size': spot.label.length >= 4 ? '11.5' : '13.5',
            'font-weight': '800',
            fill: ink,
          },
          spot.label
        )
      );
    } else {
      labelGroup.appendChild(
        el(
          'text',
          {
            x: '0',
            y: '0.8',
            'text-anchor': 'middle',
            'dominant-baseline': 'middle',
            'font-size': spot.label.length >= 4 ? '12.5' : '14.5',
            'font-weight': '800',
            fill: ink,
          },
          spot.label
        )
      );
    }

    g.appendChild(labelGroup);

    const activate = () => onSelectSpot(spot.id);
    g.addEventListener('click', activate);
    g.addEventListener('keydown', (evt) => {
      if (evt.key === 'Enter' || evt.key === ' ') {
        evt.preventDefault();
        activate();
      }
    });

    svg.appendChild(g);
  }

  container.appendChild(svg);
}
