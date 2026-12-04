'use strict';

const $ = id => document.getElementById(id),
    clone = o => JSON.parse(JSON.stringify(o)),
    clamp = (n, a, b) => Math.max(a, Math.min(b, n)),
    int = n => Math.round(Number(n)),
    NS = 'http://www.w3.org/2000/svg';

const catalog = {
    bunk: ['تخت دوطبقه', 100, 205, '#75999a'],
    bed: ['تخت یک‌نفره', 95, 200, '#75999a'],
    desk: ['میز', 120, 60, '#c6a17a'],
    chair: ['صندلی', 45, 45, '#9aabb8'],
    tv: ['تلویزیون', 105, 10, '#36434c'],
    sofa: ['مبل', 150, 75, '#b3a5c3'],
    shelf: ['کتابخانه', 80, 30, '#c5b39b'],
    drawer: ['دراور', 70, 45, '#c5b39b'],
    rug: ['فرش', 150, 100, '#e4d5bb'],
    custom: ['وسیله دلخواه', 60, 60, '#b5c9a7']
};

const roomDefs = [
    ['width', 'عرض اتاق', 150, 1500],
    ['length', 'طول اتاق', 150, 1500],
    ['closetDepth', 'عمق کمد', 0, 150],
    ['clearance', 'مسیر جلوی کمد', 0, 150],
    ['doorWidth', 'عرض درب ورودی', 0, 150],
    ['windowX', 'فاصله پنجره از چپ', 0, 1500],
    ['windowWidth', 'عرض پنجره', 0, 1500]
];

let plan = null,
    version = 0,
    selected = null,
    dirty = false,
    saving = false,
    drag = null,
    undo = [],
    redo = [],
    conflict = false;

// =========================================================
// APPLICATION STATE
// =========================================================

function status(msg, err = false) {
    $('status').textContent = msg;
    $('status').classList.toggle('error', err);
}

function controls() {
    $('save').disabled = !plan || !dirty || saving || !!drag;
    $('undo').disabled = !undo.length || saving || !!drag;
    $('redo').disabled = !redo.length || saving || !!drag;
}

function changed() {
    dirty = true;
    status('تغییرات ذخیره نشده — نسخه مبنا ' + version);
    controls();
}

function remember(p) {
    undo.push(clone(p));

    if (undo.length > 60) undo.shift();

    redo = [];
}

function mutate(fn) {
    if (!plan || saving || drag) return;

    const old = clone(plan);

    fn();

    if (JSON.stringify(old) !== JSON.stringify(plan)) {
        remember(old);
        changed();
    }

    render();
}

function normalize() {
    const r = plan.room;

    r.windowX = clamp(r.windowX, 0, r.width);

    r.windowWidth = clamp(
        r.windowWidth,
        0,
        r.width - r.windowX
    );

    r.doorWidth = clamp(
        r.doorWidth,
        0,
        Math.min(r.width, r.length)
    );

    r.clearance = clamp(r.clearance, 0, r.length);

    for (const i of plan.items) {
        i.w = clamp(i.w, 5, r.width);
        i.h = clamp(i.h, 5, r.length);
        i.x = clamp(i.x, 0, r.width - i.w);
        i.y = clamp(i.y, 0, r.length - i.h);
    }
}

// =========================================================
// FORM FIELDS
// =========================================================

function field(
    parent,
    label,
    key,
    value,
    min,
    max,
    callback,
    full = false
) {
    const l = document.createElement('label');

    if (full) l.className = 'full';

    l.textContent = label;

    const i = document.createElement('input');

    i.type = min === null ? 'text' : 'number';
    i.value = value;
    i.dataset.key = key;

    if (min !== null) {
        i.min = min;
        i.max = max;
        i.step = 1;
    } else {
        i.maxLength = 80;
    }

    i.addEventListener('change', () => {
        if (
            i.type === 'number' &&
            (
                i.value === '' ||
                !Number.isFinite(Number(i.value))
            )
        ) {
            i.value = value;
            return;
        }

        callback(
            i.type === 'number'
                ? clamp(
                    int(i.value),
                    Number(i.min),
                    Number(i.max)
                )
                : i.value.trim() || value
        );
    });

    l.append(i);
    parent.append(l);
}

function renderFields() {
    if (!plan) return;

    const room = $('roomFields');

    room.replaceChildren();

    for (const [k, l, min, max] of roomDefs) {
        field(
            room,
            l,
            k,
            plan.room[k],
            min,
            max,
            v => mutate(() => {
                plan.room[k] = v;
                normalize();
            })
        );
    }

    renderInspector();
}

function renderInspector() {
    const i = plan?.items.find(x => x.id === selected);

    $('empty').hidden = !!i;
    $('selected').hidden = !i;

    const el = $('itemFields');

    el.replaceChildren();

    if (!i) return;

    field(
        el,
        'نام وسیله',
        'name',
        i.name,
        null,
        null,
        v => mutate(() => i.name = v),
        true
    );

    for (const [k, l, min, max] of [
        ['w', 'عرض (افقی)', 5, plan.room.width],
        ['h', 'طول (عمودی)', 5, plan.room.length],
        ['x', 'فاصله از چپ', 0, plan.room.width - i.w],
        ['y', 'فاصله از بالا', 0, plan.room.length - i.h]
    ]) {
        field(
            el,
            l,
            k,
            i[k],
            min,
            max,
            v => mutate(() => {
                i[k] = v;
                normalize();
            })
        );
    }
}

// =========================================================
// SVG HELPERS
// =========================================================

function el(tag, attrs = {}, parent = $('plan'), content) {
    const e = document.createElementNS(NS, tag);

    for (const [k, v] of Object.entries(attrs)) {
        e.setAttribute(k, v);
    }

    if (content !== undefined) {
        e.textContent = content;
    }

    parent.append(e);

    return e;
}

const rect = (p, x, y, w, h, a = {}) =>
    el('rect', {
        x,
        y,
        width: w,
        height: h,
        ...a
    }, p);

const line = (p, x1, y1, x2, y2, a = {}) =>
    el('line', {
        x1,
        y1,
        x2,
        y2,
        ...a
    }, p);

const txt = (p, x, y, s, a = {}) =>
    el('text', {
        x,
        y,
        'text-anchor': 'middle',
        'font-size': 11,
        fill: '#43514d',
        ...a
    }, p, s);

const overlap = (a, b) =>
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y;

// =========================================================
// COLLISION DETECTION
// =========================================================

function issues() {
    const bad = new Set(),
        messages = [],
        r = plan.room,
        solid = plan.items.filter(i => i.type !== 'rug');

    for (let a = 0; a < solid.length; a++) {
        const i = solid[a];

        if (
            r.clearance &&
            i.y + i.h > r.length - r.clearance
        ) {
            bad.add(i.id);

            messages.push(
                i.name + ' در مسیر دسترسی کمد است.'
            );
        }

        if (
            r.doorWidth &&
            Math.hypot(i.x, i.y) < r.doorWidth
        ) {
            bad.add(i.id);

            messages.push(
                i.name + ' در محدوده بازشوی درب است.'
            );
        }

        for (let b = a + 1; b < solid.length; b++) {
            if (overlap(i, solid[b])) {
                bad.add(i.id);
                bad.add(solid[b].id);

                messages.push(
                    'تداخل: ' + i.name +
                    ' و ' + solid[b].name
                );
            }
        }
    }

    return { bad, messages };
}

// =========================================================
// DRAW ROOM
// =========================================================

function draw() {
    if (!plan) return;

    const p = $('plan'),
        r = plan.room,
        W = r.width,
        H = r.length,
        C = r.closetDepth;

    const unit = Math.max(
        1,
        Math.max(W, H) / 450
    );

    p.setAttribute(
        'viewBox',
        `${-45 * unit} ${-38 * unit} ${
            W + 90 * unit
        } ${H + C + 70 * unit}`
    );

    p.replaceChildren();

    rect(p, 0, 0, W, H, {
        fill: '#eee6d8'
    });

    // Floor grid

    const step = Math.max(
        20,
        Math.ceil(Math.max(W, H) / 500) * 20
    );

    for (let y = step; y < H; y += step) {
        line(p, 0, y, W, y, {
            stroke: '#dfd4c5',
            'stroke-width': .6 * unit
        });
    }

    for (let x = step; x < W; x += step) {
        line(p, x, 0, x, H, {
            stroke: '#e4dacd',
            'stroke-width': .5 * unit
        });
    }

    // Closet clearance

    if ($('guide').checked && r.clearance) {
        rect(
            p,
            0,
            H - r.clearance,
            W,
            r.clearance,
            {
                fill: '#b9d8bd',
                'fill-opacity': .65
            }
        );

        line(
            p,
            0,
            H - r.clearance,
            W,
            H - r.clearance,
            {
                stroke: '#73917a',
                'stroke-dasharray': '5 4'
            }
        );

        txt(
            p,
            W / 2,
            H - r.clearance / 2,
            `مسیر کمد: ${r.clearance} cm`,
            {
                'font-size': 11 * unit,
                fill: '#396547'
            }
        );
    }

    // Walls

    const wall = {
        stroke: '#3f4a46',
        'stroke-width': 3 * unit,
        'stroke-linecap': 'square'
    };

    line(p, 0, r.doorWidth, 0, H, wall);
    line(p, 0, H, W, H, wall);
    line(p, W, 0, W, H, wall);
    line(p, 0, 0, W, 0, wall);

    // Window

    if (r.windowWidth) {
        line(
            p,
            r.windowX,
            0,
            r.windowX + r.windowWidth,
            0,
            {
                stroke: '#78bcd6',
                'stroke-width': 6 * unit
            }
        );

        line(
            p,
            r.windowX,
            0,
            r.windowX + r.windowWidth,
            0,
            {
                stroke: '#f5fcff',
                'stroke-width': 1.5 * unit
            }
        );

        txt(
            p,
            r.windowX + r.windowWidth / 2,
            -8 * unit,
            'پنجره',
            {
                'font-size': 10 * unit,
                fill: '#39738a'
            }
        );
    }

    // Entrance door

    if (r.doorWidth) {
        const d = r.doorWidth;

        el('path', {
            d: `M0 0 L${d} 0 A${d} ${d} 0 0 1 0 ${d} Z`,
            fill: '#d5c6ad',
            'fill-opacity': .65
        });

        el('path', {
            d: `M${d} 0 A${d} ${d} 0 0 1 0 ${d}`,
            fill: 'none',
            stroke: '#8d755a',
            'stroke-dasharray': '4 3',
            'stroke-width': 1.2 * unit
        });

        line(p, 0, 0, d, 0, {
            stroke: '#9b7651',
            'stroke-width': 3 * unit
        });

        txt(
            p,
            d * .38,
            d * .35,
            'ورودی',
            {
                'font-size': 10 * unit
            }
        );
    }

    // Sliding closet

    if (C) {
        rect(p, 0, H, W, C, {
            fill: '#c8b39b',
            stroke: '#78614c',
            'stroke-width': 1.5 * unit
        });

        const doors = Math.max(
            2,
            Math.round(W / 80)
        );

        for (let a = 0; a < doors; a++) {
            const x = a * W / doors;

            rect(
                p,
                x + 1,
                H + 2,
                W / doors - 2,
                Math.max(0, C - 4),
                {
                    fill: '#d2bea8',
                    stroke: '#a38c73',
                    'stroke-width': .7 * unit
                }
            );

            line(
                p,
                x + W / doors - 10,
                H + 5,
                x + W / doors - 10,
                H + Math.min(C - 4, 20),
                {
                    stroke: '#79644f',
                    'stroke-width': 2 * unit
                }
            );
        }

        txt(
            p,
            W / 2,
            H + C / 2 + 4 * unit,
            'کمد کشویی سرتاسری',
            {
                'font-size': 12 * unit,
                'font-weight': 'bold'
            }
        );
    }

    // =====================================================
    // DRAW FURNITURE
    // =====================================================

    const { bad, messages } = issues();

    const items = [...plan.items].sort(
        (a, b) =>
            (a.type === 'rug' ? 0 : 1) -
            (b.type === 'rug' ? 0 : 1)
    );

    for (const i of items) {
        const { x, y, w, h } = i;

        const g = el('g', {
            'data-id': i.id,
            class: 'furniture'
        });

        rect(g, x, y, w, h, {
            rx: Math.min(4, w / 5, h / 5),
            fill: catalog[i.type][3],
            stroke: bad.has(i.id)
                ? '#c4473d'
                : selected === i.id
                    ? '#126d5d'
                    : '#796f62',
            'stroke-width': selected === i.id
                ? 3 * unit
                : bad.has(i.id)
                    ? 2.5 * unit
                    : 1.2 * unit
        });

        const pad = Math.min(6, w / 8, h / 8);

        // Beds

        if (['bunk', 'bed'].includes(i.type)) {
            rect(
                g,
                x + pad,
                y + pad,
                w - 2 * pad,
                h - 2 * pad,
                {
                    rx: 3,
                    fill: '#e7e9e0'
                }
            );

            const vertical = h >= w;

            if (vertical) {
                rect(
                    g,
                    x + pad * 2,
                    y + pad * 2,
                    w - 4 * pad,
                    Math.min(h / 4, 30),
                    {
                        rx: 4,
                        fill: '#fffdf5'
                    }
                );

                rect(
                    g,
                    x + pad,
                    y + h * .28,
                    w - 2 * pad,
                    h * .72 - pad,
                    {
                        rx: 3,
                        fill: '#63888a'
                    }
                );
            } else {
                rect(
                    g,
                    x + pad * 2,
                    y + pad * 2,
                    Math.min(w / 4, 30),
                    h - 4 * pad,
                    {
                        rx: 4,
                        fill: '#fffdf5'
                    }
                );

                rect(
                    g,
                    x + w * .28,
                    y + pad,
                    w * .72 - pad,
                    h - 2 * pad,
                    {
                        rx: 3,
                        fill: '#63888a'
                    }
                );
            }

            // Bunk bed ladder

            if (i.type === 'bunk') {
                const lx = vertical
                    ? x + w - pad * 2
                    : x + w * .62;

                const ly = vertical
                    ? y + h * .65
                    : y + h - pad * 2;

                const lw = vertical
                    ? pad * 2
                    : w * .3;

                const lh = vertical
                    ? h * .3
                    : pad * 2;

                rect(g, lx, ly, lw, lh, {
                    fill: '#b08b64',
                    stroke: '#715a42'
                });

                for (let k = 1; k < 5; k++) {
                    if (vertical) {
                        line(
                            g,
                            lx,
                            ly + lh * k / 5,
                            lx + lw,
                            ly + lh * k / 5,
                            {
                                stroke: '#eee2cd'
                            }
                        );
                    } else {
                        line(
                            g,
                            lx + lw * k / 5,
                            ly,
                            lx + lw * k / 5,
                            ly + lh,
                            {
                                stroke: '#eee2cd'
                            }
                        );
                    }
                }
            }
        }

        // Chair

        else if (i.type === 'chair') {
            rect(
                g,
                x + pad,
                y + pad,
                w - 2 * pad,
                h - 2 * pad,
                {
                    rx: Math.min(w, h) / 4,
                    fill: '#c5d0d7'
                }
            );
        }

        // Desk

        else if (
            i.type === 'desk' &&
            Math.min(w, h) >= 25
        ) {
            if (w >= h) {
                rect(
                    g,
                    x + w * .3,
                    y + pad,
                    w * .4,
                    Math.min(h * .18, 12),
                    {
                        rx: 2,
                        fill: '#45535c'
                    }
                );
            } else {
                rect(
                    g,
                    x + pad,
                    y + h * .3,
                    Math.min(w * .18, 12),
                    h * .4,
                    {
                        rx: 2,
                        fill: '#45535c'
                    }
                );
            }
        }

        // Furniture labels

        const small = Math.min(w, h) < 28 * unit;

        const textAttrs = {
            'font-size': Math.max(
                7 * unit,
                Math.min(
                    11 * unit,
                    Math.max(w, h) /
                    (Math.max(i.name.length, 5) * .62)
                )
            ),
            'font-weight': 'bold',
            fill: ['bunk', 'bed', 'tv'].includes(i.type)
                ? '#fff'
                : '#37403a'
        };

        if (!small) {
            txt(
                g,
                x + w / 2,
                y + h / 2 - 2 * unit,
                i.name.length > 23
                    ? i.name.slice(0, 22) + '…'
                    : i.name,
                textAttrs
            );

            if (Math.min(w, h) > 38 * unit) {
                txt(
                    g,
                    x + w / 2,
                    y + h / 2 + 12 * unit,
                    `${w} × ${h}`,
                    {
                        'font-size': 9 * unit,
                        fill: textAttrs.fill
                    }
                );
            }
        } else if (i.type === 'tv') {
            const cx = x + w / 2;
            const cy = y + h / 2;

            txt(g, cx, cy, 'TV', {
                'font-size': 8 * unit,
                fill: '#fff',
                transform: h > w
                    ? `rotate(-90 ${cx} ${cy})`
                    : ''
            });
        }
    }

    // =====================================================
    // DIMENSION LINES
    // =====================================================

    line(
        p,
        0,
        -25 * unit,
        W,
        -25 * unit,
        {
            stroke: '#7c8983'
        }
    );

    for (const x of [0, W]) {
        line(
            p,
            x,
            -29 * unit,
            x,
            -21 * unit,
            {
                stroke: '#7c8983'
            }
        );
    }

    txt(
        p,
        W / 2,
        -30 * unit,
        `${W} cm`,
        {
            'font-size': 12 * unit
        }
    );

    line(
        p,
        W + 23 * unit,
        0,
        W + 23 * unit,
        H,
        {
            stroke: '#7c8983'
        }
    );

    for (const y of [0, H]) {
        line(
            p,
            W + 19 * unit,
            y,
            W + 27 * unit,
            y,
            {
                stroke: '#7c8983'
            }
        );
    }

    txt(
        p,
        W + 34 * unit,
        H / 2,
        `${H} cm`,
        {
            'font-size': 12 * unit,
            transform: `rotate(-90 ${
                W + 34 * unit
            } ${H / 2})`
        }
    );

    // =====================================================
    // WARNINGS
    // =====================================================

    const warning = $('warnings');

    warning.replaceChildren();

    if (!messages.length) {
        const q = document.createElement('p');

        q.className = 'ok';
        q.textContent =
            '✓ تداخل مشخصی در نقشه دیده نمی‌شود.';

        warning.append(q);
    } else {
        for (const m of messages.slice(0, 20)) {
            const q = document.createElement('p');

            q.textContent = '⚠ ' + m;

            warning.append(q);
        }
    }

    if (messages.length > 20) {
        const q = document.createElement('p');

        q.textContent =
            `و ${messages.length - 20} هشدار دیگر`;

        warning.append(q);
    }

    // =====================================================
    // ROOM STATISTICS
    // =====================================================

    const solid = plan.items.filter(
        i => !['rug', 'tv'].includes(i.type)
    );

    const area = r.width * r.length / 1e4;

    const footprints = solid.reduce(
        (s, i) => s + i.w * i.h / 1e4,
        0
    );

    $('stats').replaceChildren();

    for (const [k, v] of [
        ['مساحت اتاق', area.toFixed(2) + ' m²'],
        ['مجموع سطح وسایل کف', footprints.toFixed(2) + ' m²'],
        ['مسیر کمد', r.clearance + ' cm']
    ]) {
        const row = document.createElement('p');
        const a = document.createElement('span');
        const b = document.createElement('strong');

        a.textContent = k;
        b.textContent = v;

        row.append(a, b);

        $('stats').append(row);
    }
}

// =========================================================
// ITEM LIST
// =========================================================

function renderList() {
    const p = $('items');

    p.replaceChildren();

    $('count').textContent = `(${plan.items.length})`;

    for (const i of plan.items) {
        const b = document.createElement('button');
        const t = document.createElement('span');
        const s = document.createElement('small');

        b.type = 'button';

        b.classList.toggle(
            'active',
            selected === i.id
        );

        t.textContent = i.name;
        s.textContent = `${i.w}×${i.h}`;

        b.append(t, s);

        b.onclick = () => {
            selected = i.id;
            render();
        };

        p.append(b);
    }
}

function render() {
    if (!plan) return;

    draw();
    renderFields();
    renderList();
    controls();
}

// =========================================================
// ADD FURNITURE
// =========================================================

function newId() {
    return globalThis.crypto?.randomUUID?.() ||
        (
            'i' +
            Date.now().toString(36) +
            Math.random().toString(36).slice(2)
        );
}

function add(type, source) {
    if (plan.items.length >= 100) {
        status('حداکثر ۱۰۰ وسیله مجاز است.', true);
        return;
    }

    mutate(() => {
        const [name, w, h] = catalog[type];
        const r = plan.room;

        const i = source
            ? {
                ...source,
                id: newId(),
                name: source.name.slice(0, 74) + ' (کپی)',
                x: source.x + 10,
                y: source.y + 10
            }
            : {
                id: newId(),
                type,
                name,
                w,
                h,
                x: Math.round((r.width - w) / 2),
                y: Math.round((r.length - h) / 2)
            };

        plan.items.push(i);

        normalize();

        selected = i.id;
    });
}

for (const [type, [name]] of Object.entries(catalog)) {
    const b = document.createElement('button');

    b.textContent = '+ ' + name;

    b.onclick = () => {
        if (plan) add(type);
    };

    $('palette').append(b);
}

// =========================================================
// DRAG AND DROP
// =========================================================

function localPoint(e) {
    const svg = $('plan');
    const p = svg.createSVGPoint();

    p.x = e.clientX;
    p.y = e.clientY;

    return p.matrixTransform(
        svg.getScreenCTM().inverse()
    );
}

$('plan').addEventListener('pointerdown', e => {
    if (!plan || saving || drag || e.button !== 0) {
        return;
    }

    const target = e.target.closest('[data-id]');

    if (!target) {
        selected = null;
        render();
        return;
    }

    e.preventDefault();

    selected = target.dataset.id;

    const i = plan.items.find(
        a => a.id === selected
    );

    const p = localPoint(e);

    drag = {
        id: i.id,
        pointer: e.pointerId,
        dx: p.x - i.x,
        dy: p.y - i.y,
        before: clone(plan)
    };

    $('plan').setPointerCapture(e.pointerId);

    render();
});

$('plan').addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.pointer) {
        return;
    }

    const i = plan.items.find(
        a => a.id === drag.id
    );

    const p = localPoint(e);

    const step = $('snap').checked ? 5 : 1;

    i.x = clamp(
        Math.round((p.x - drag.dx) / step) * step,
        0,
        plan.room.width - i.w
    );

    i.y = clamp(
        Math.round((p.y - drag.dy) / step) * step,
        0,
        plan.room.length - i.h
    );

    draw();
});

function endDrag(e, cancel = false) {
    if (!drag || e.pointerId !== drag.pointer) {
        return;
    }

    const old = drag.before;

    drag = null;

    if (cancel) {
        plan = old;
    } else if (
        JSON.stringify(old) !== JSON.stringify(plan)
    ) {
        remember(old);
        changed();
    }

    render();
}

$('plan').addEventListener(
    'pointerup',
    e => endDrag(e)
);

$('plan').addEventListener(
    'pointercancel',
    e => endDrag(e, true)
);

$('plan').addEventListener(
    'lostpointercapture',
    e => endDrag(e)
);

// =========================================================
// FURNITURE ACTIONS
// =========================================================

$('guide').onchange = () => draw();

$('rotate').onclick = () => mutate(() => {
    const i = plan.items.find(
        a => a.id === selected
    );

    if (!i) return;

    [i.w, i.h] = [i.h, i.w];

    normalize();
});

$('duplicate').onclick = () => {
    const i = plan.items.find(
        a => a.id === selected
    );

    if (i) add(i.type, i);
};

$('delete').onclick = () => mutate(() => {
    plan.items = plan.items.filter(
        i => i.id !== selected
    );

    selected = null;
});

// =========================================================
// UNDO AND REDO
// =========================================================

$('undo').onclick = () => {
    if (!undo.length || saving || drag) return;

    redo.push(clone(plan));

    plan = undo.pop();

    changed();
    render();
};

$('redo').onclick = () => {
    if (!redo.length || saving || drag) return;

    undo.push(clone(plan));

    plan = redo.pop();

    changed();
    render();
};

// =========================================================
// SERVER SYNCHRONIZATION
// =========================================================

function apply(s) {
    plan = s.plan;
    version = s.version;
    dirty = false;
    conflict = false;
    undo = [];
    redo = [];

    if (!plan.items.some(i => i.id === selected)) {
        selected = null;
    }

    render();

    status(
        'نقشه مشترک • نسخه ' +
        version +
        ' • همگام با سرور'
    );
}

async function fetchState() {
    const r = await fetch('/api/plan', {
        cache: 'no-store'
    });

    if (!r.ok) {
        throw Error('HTTP ' + r.status);
    }

    return r.json();
}

async function load(force = false) {
    if (saving || drag) return;

    if (
        force &&
        dirty &&
        !confirm('تغییرات ذخیره‌نشده حذف شوند؟')
    ) {
        return;
    }

    try {
        const s = await fetchState();

        if (saving || drag) return;

        if (
            force ||
            !plan ||
            (
                !dirty &&
                s.version > version &&
                !document.activeElement?.matches('input')
            )
        ) {
            apply(s);
        } else if (dirty && s.version > version) {
            conflict = true;

            status(
                'نسخه جدیدی توسط شخص دیگری ذخیره شده؛ قبل از جایگزینی تأیید لازم است.',
                true
            );
        }
    } catch (e) {
        if (force || !plan) {
            status(
                'خطا در ارتباط با سرور: ' + e.message,
                true
            );
        }
    }
}

$('reload').onclick = () => load(true);

// =========================================================
// SAVE PLAN
// =========================================================

$('save').onclick = async () => {
    if (!dirty || saving || drag) return;

    saving = true;

    controls();

    try {
        let base = version;

        if (conflict) {
            const latest = await fetchState();

            if (!confirm(
                'نقشه دیگری ذخیره شده است. آیا مطمئنید که می‌خواهید کل نقشه مشترک را با نسخه خود جایگزین کنید؟'
            )) {
                return;
            }

            base = latest.version;
        }

        const res = await fetch('/api/plan', {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                version: base,
                plan
            })
        });

        const data = await res.json();

        if (res.status === 409) {
            conflict = true;

            status(
                'شخص دیگری زودتر ذخیره کرد. دوباره ذخیره کنید و جایگزینی را تأیید کنید، یا آخرین نسخه را دریافت کنید.',
                true
            );

            return;
        }

        if (!res.ok) {
            throw Error(data.error || res.status);
        }

        version = data.version;
        dirty = false;
        conflict = false;

        status(
            'ذخیره شد • نسخه ' +
            version +
            ' • برای همه بازدیدکنندگان'
        );

    } catch (e) {
        status(
            'ذخیره نشد: ' + e.message,
            true
        );
    } finally {
        saving = false;
        controls();
    }
};

// =========================================================
// EXPORT JSON — UPDATED
// =========================================================

$('export').onclick = () => {
    if (!plan) return;

    // Ask the user for a filename.
    const input = window.prompt(
        'نام فایل نقشه را وارد کنید:',
        'room-plan'
    );

    // Cancel the download if the user clicks Cancel.
    if (input === null) return;

    // Sanitize the filename and remove duplicate extensions.
    let name = input
        .trim()
        .replace(/(?:\.json)+$/i, '')
        .replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '_')
        .trim()
        .replace(/[. ]+$/g, '');

    // Use the default filename if the input is empty.
    if (!name) {
        name = 'room-plan';
    }

    // Prevent reserved Windows filenames.
    if (
        /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name)
    ) {
        name = '_' + name;
    }

    // Create the JSON file.
    const u = URL.createObjectURL(
        new Blob(
            [JSON.stringify(plan, null, 2)],
            {
                type: 'application/json'
            }
        )
    );

    // Trigger the download.
    const a = document.createElement('a');

    a.href = u;
    a.download = name + '.json';

    a.click();

    // Release the temporary object URL.
    setTimeout(
        () => URL.revokeObjectURL(u),
        1000
    );
};

// =========================================================
// VALIDATE IMPORTED JSON
// =========================================================

function validImport(p) {
    const r = p?.room;

    const bounded = (n, min, max) =>
        Number.isInteger(n) &&
        n >= min &&
        n <= max;

    if (
        !r ||
        !Array.isArray(p.items) ||
        p.items.length > 100
    ) {
        throw Error('ساختار فایل نامعتبر است');
    }

    for (const [k, , min, max] of roomDefs) {
        if (!bounded(r[k], min, max)) {
            throw Error('ابعاد اتاق نامعتبر است');
        }
    }

    if (
        r.windowX + r.windowWidth > r.width ||
        r.doorWidth > Math.min(r.width, r.length) ||
        r.clearance > r.length
    ) {
        throw Error('ابعاد بازشو نامعتبر است');
    }

    const ids = new Set();

    for (const i of p.items) {
        if (
            !i ||
            typeof i.id !== 'string' ||
            !/^[a-zA-Z0-9_-]{1,64}$/.test(i.id) ||
            ids.has(i.id) ||
            !Object.hasOwn(catalog, i.type) ||
            typeof i.name !== 'string' ||
            !i.name.trim() ||
            i.name.length > 80 ||
            !bounded(i.w, 5, r.width) ||
            !bounded(i.h, 5, r.length) ||
            !bounded(i.x, 0, r.width - i.w) ||
            !bounded(i.y, 0, r.length - i.h)
        ) {
            throw Error('وسیله نامعتبر است');
        }

        ids.add(i.id);
    }

    return {
        room: Object.fromEntries(
            roomDefs.map(([k]) => [k, r[k]])
        ),
        items: p.items.map(
            ({ id, type, name, x, y, w, h }) => ({
                id,
                type,
                name,
                x,
                y,
                w,
                h
            })
        )
    };
}

// =========================================================
// IMPORT JSON
// =========================================================

$('import').onchange = async e => {
    const file = e.target.files[0];

    e.target.value = '';

    if (!file || !plan || saving || drag) return;

    try {
        if (file.size > 65536) {
            throw Error('فایل بیش از حد بزرگ است');
        }

        const parsed = JSON.parse(
            await file.text()
        );

        const p = validImport(
            parsed.plan || parsed
        );

        mutate(() => {
            plan = p;
            selected = null;
        });

    } catch (err) {
        status(
            'خطای ورود فایل: ' + err.message,
            true
        );
    }
};

// =========================================================
// PREVENT ACCIDENTAL PAGE EXIT
// =========================================================

window.addEventListener('beforeunload', e => {
    if (dirty) {
        e.preventDefault();
        e.returnValue = '';
    }
});

// =========================================================
// INITIALIZATION
// =========================================================

load();

setInterval(() => load(), 3000);
