"use strict";

window.stebelWrap = (out, { surface, color, scale, mix, add, sub, unit, cross, randomFrom }) => {
  const { PI, sin, cos, abs } = Math;
  const tau = 2 * PI;
  const tie = -1.38;
  const paper = 10;
  const satin = 11;
  const random = randomFrom(10327);
  const vary = (range) => range * (2 * random() - 1);
  const turn = (angle, radius, y) => [radius * sin(angle), y, radius * cos(angle)];

  // Stagger the corners of the lining and the outer sheets. Each sheet
  // sweeps slightly past the next one, with a curled, free leading edge.
  function sheets(lining) {
    const step = tau / 6;
    for (let i = 0; i < 6; i++) {
      const start = step * i + (lining ? .29 : -.23);
      const phase = vary(PI);
      const corner = (14 + Math.round(vary(6))) / 28;
      const high = (lining ? .93 : .83) + vary(.12);
      const tilt = vary(.23);
      const base = lining ? color(0xffeddf) : mix(color(0xf5aac0), color(0xffd7de), .5 + vary(.44));
      const crest = (u) => {
        const slope = u < corner ? u / corner : (1 - u) / (1 - corner);
        return high - (1 - slope) * (.58 + (u - .5) * tilt)
          + .06 * sin(11 * u + phase) - .10 * cos(start + 1.44 * u);
      };
      surface(out, 18, 28, (t, u) => {
        // Put one narrow row along the freshly cut edge to catch the light.
        const height = t === 1 ? 1 : t * 1.052;
        const cut = tie + (crest(u) - tie) * height;
        // Let the collar rise to just below the lowest petals (.81).
        // Ease the tips outwards, keeping the folds and binding in place.
        const y = cut <= .52 ? cut : .52 + .27 * Math.tanh((cut - .52) / .27);
        const f = Math.max(0, (cut - tie - .10) / 2.26);
        const a = start + 1.44 * u + .30 * f + .065 * sin(5 * f + phase);
        const pleat = sin(13 * a + 1.3 * f) + .52 * sin(21 * a - 2 * f + .33);
        const fold = .084 * sin(6 * a - 1.4 * f) + .05 * sin(4 * a + f);
        const roll = u ** 4 * (.17 + .05 * cos(6 * u + phase));
        const radius = (lining ? .317 : .335)
          + ((lining ? 1.56 : 2.03) + .29 * u + roll + fold) * f ** 1.11
          + (.045 * f + .119 * sin(PI * f)) * pleat;
        return turn(a, radius, y);
      }, (t, u) => {
        const shade = .84 + .16 * Math.sqrt(t) - .14 * (1 - u) ** 4;
        return t === 1 ? mix(base, [1, 1, 1], .58) : scale(base, shade);
      }, paper);
    }
  }
  sheets(true);
  sheets(false);

  // Loose paper below the cinched waist. The cut is shorter under the bow.
  for (let i = 0; i < 6; i++) {
    const phase = vary(PI);
    const length = .47 + vary(.11);
    surface(out, 7, 24, (t, u) => {
      const a = i * tau / 6 + 1.37 * u + t * .065;
      const edge = length + .11 * abs(2 * u - 1) - .10 * cos(a);
      const y = tie - edge * t;
      const pleat = .08 * sin(13 * a - .78 * t) + .028 * sin(25 * a + phase);
      const flare = Math.max(0, t * edge - .09);
      return turn(a, .332 + flare * (.41 + .18 * u + 2.25 * pleat), y);
    }, (t, u) => scale(color(0xfbc2cf), .69 + .24 * t + .055 * u), paper);
  }

  const silk = color(0xcb4266);
  const highlight = color(0xff99ac);
  function fabric(u, light) {
    const seam = (2 * u - 1) ** 16;
    return scale(mix(silk, highlight, .09 + .29 * seam), light);
  }

  for (const layer of [0, 1]) {
    surface(out, 8, 48, (t, u) => {
      const a = u * tau;
      const y = tie + (t - .5) * .19 + (layer ? .036 : -.035) * sin(a + .48);
      const radius = .353 + .016 * layer + .010 * sin(t * PI) + .005 * sin(t * 12 + a);
      return turn(a, radius, y);
    }, (t) => fabric(t, layer ? .94 : .79), satin);
  }

  // Sweep a cupped strip along a 3D centreline. Project its preferred
  // crosswise direction off the tangent to keep the width through a bend.
  function ribbon(path, direction, width, tail) {
    surface(out, 44, 12, (t, u) => {
      const v = 2 * u - 1;
      const tangent = unit(sub(path(t + .001), path(t - .001)));
      const normal = unit(cross(tangent, direction(t)));
      const across = cross(normal, tangent);
      const hem = .012 * v ** 8;
      const fold = .022 * sin(v * 4 + 8 * t) * (1 - Math.min(1, t * 4));
      const dip = .016 * v * v * cos(t * 8) + hem + fold;
      const p = add(add(path(t), scale(across, v * width(t))), scale(normal, dip));
      if (tail) p[1] += .084 * t ** 10 * v;
      return p;
    }, (t, u) => {
      const shade = .98 - .29 * (1 - t) ** 7 - (tail ? 0 : .29 * t ** 6);
      return fabric(u, shade + .045 * sin(PI * u));
    }, satin);
  }

  for (const side of [-1, 1]) {
    ribbon((t) => {
      const arc = sin(PI * t);
      const bend = sin(tau * t);
      return [
        side * (.033 + (.78 + .069 * side) * arc),
        tie + (.21 - .078 * side) * arc + (.168 + .021 * side) * bend,
        .435 + .209 * arc + .124 * bend,
      ];
    }, (t) => [0, 1, -.53 + .72 * sin(tau * t + side)],
    (t) => .055 + .087 * sin(PI * t), false);

    ribbon((t) => [
      side * (.04 + (.58 + .14 * side) * t + .11 * sin(PI * t * (1.5 - .37 * side))),
      tie - (1.29 + .083 * side) * t,
      .452 + .165 * sin(PI * t) + .064 * sin(t * (9 + side) - .3),
    ], (t) => {
      const twist = side * (.84 * sin((7.1 + 1.2 * side) * t + .27 * side) - .31);
      return [cos(twist), 0, sin(twist)];
    }, (t) => .054 + .067 * Math.min(1, 4 * t), true);
  }

  // A small gathered knot wraps around the loop and tail ends.
  surface(out, 16, 28, (t, u) => {
    const a = u * tau;
    const v = 2 * t - 1;
    const x = .132 * v;
    const r = (1 - .18 * v ** 4) + .055 * cos(7 * v + .85 * sin(a));
    return [x + .024 * sin(a), tie + .142 * r * sin(a) - .23 * x, .46 + .125 * r * cos(a)];
  }, (t, u) => fabric(t, .97 - .072 * cos(tau * u + PI)), satin);
};
