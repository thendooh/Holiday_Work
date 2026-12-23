/** Points along every strand. */
export const RIBBON_POINTS = 240;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler3D;
`;

/** Fills one slice of a repeating block of noise. Doing this once makes the gas cheap to paint. */
export const NOISE = `${HEAD}
uniform float uSlice;
uniform float uSize;
out vec4 color;

vec3 hash(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)),
           dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453);
}
float gradientNoise(vec3 p, float period, float seed) {
  p *= period;
  vec3 i = floor(p);
  vec3 f = p - i;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float sum = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 corner = vec3(k & 1, (k >> 1) & 1, k >> 2);
    vec3 slope = hash(mod(i + corner, period) + seed) * 2.0 - 1.0;
    vec3 weight = mix(1.0 - u, u, corner);
    sum += weight.x * weight.y * weight.z * dot(slope, f - corner);
  }
  return sum;
}
/** Distance to the nearest of many scattered points: billows, or strings when turned inside out. */
float cells(vec3 p, float period, float seed) {
  p *= period;
  vec3 i = floor(p);
  vec3 f = p - i;
  float nearest = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 cell = vec3(x, y, z);
    vec3 d = cell + hash(mod(i + cell, period) + seed) - f;
    nearest = min(nearest, dot(d, d));
  }
  return 1.0 - sqrt(nearest);
}
void main() {
  vec3 p = vec3(gl_FragCoord.xy, uSlice + 0.5) / uSize;
  float a = 0.0, b = 0.0, size = 1.0;
  for (int i = 0; i < 4; i++) {
    float period = 4.0 * exp2(float(i));
    a += size * gradientNoise(p, period, 0.0);
    b += size * gradientNoise(p, period, 37.0);
    size *= 0.5;
  }
  float billow = cells(p, 4.0, 11.0) * 0.6 + cells(p, 8.0, 5.0) * 0.28 + cells(p, 16.0, 7.0) * 0.12;
  color = vec4(0.5 + 0.6 * a, 0.5 + 0.6 * b, billow, 1.0);
}`;

/**
 * Walks through a cloud of glowing gas, step by step, the way light does. A lamp sits inside it, and
 * gas between the lamp and a point throws a shadow on it. That is what gives the cloud its depth.
 */
export const GAS = `${HEAD}
uniform sampler3D uNoise;
uniform sampler2D uBefore;
uniform vec2 uPixels;
uniform float uFlow;
uniform float uFrame;
uniform float uPush;
uniform float uFullness;
uniform float uStringy;
uniform float uFresh;
uniform vec3 uThin;
uniform vec3 uDense;
uniform vec3 uLamp;
uniform vec3 uPlace;
uniform mat3 uCamera;
uniform vec3 uEye;
out vec4 color;

const int STEPS = 34;
const float NEAR = 0.4;
const float FAR = 4.6;

float gasAt(vec3 p, bool isClose, out float mood) {
  // Large, slow currents bend the finer gas.
  vec3 bend = texture(uNoise, (p + uPlace) * 0.13 + vec3(0.0, uFlow * 0.006, uFlow * 0.004)).rgb - 0.5;
  vec3 q = (p + uPlace) * 0.3 + bend * 0.62;
  vec4 body = texture(uNoise, q + vec3(uFlow * 0.005, 0.0, -uFlow * 0.004));
  mood = body.g + 0.7 * bend.x;
  // Where two currents meet, gas is squeezed into thin sheets, seen from the side as strings.
  float sheets = 1.0 - abs(2.0 * body.r - 1.0) * 3.4;
  float shape = mix(body.r * 0.7 + body.b * 0.55, 0.62 * sheets + 0.42 * body.b, uStringy);
  if (isClose) {
    vec4 fine = texture(uNoise, q * 3.3 + bend * 0.8 - uFlow * 0.008);
    vec4 finest = texture(uNoise, q * 9.7 - bend * 0.9 + uFlow * 0.01);
    shape -= (0.68 - fine.b) * 0.42 + (0.68 - finest.b) * 0.2;
    shape += 0.16 * (1.0 - abs(2.0 * fine.r - 1.0) * 3.0);
  }
  shape -= (1.0 - uFullness) * 0.92;
  // The cloud thins out far from its heart, so space stays dark around it.
  shape -= 0.15 * dot(p, p) - 0.09;
  return clamp(shape * 3.6, 0.0, 1.0);
}

void main() {
  vec2 view = (gl_FragCoord.xy - 0.5 * uPixels) / min(uPixels.x, uPixels.y);
  vec3 ray = uCamera * normalize(vec3(view, 1.15));
  // Each pixel starts at its own depth, and at a new one every frame. Averaged over a few frames,
  // the steps disappear.
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(uFrame, 64.0),
                                             vec2(0.06711056, 0.00583715))));
  float stride = (FAR - NEAR) / float(STEPS);
  vec3 light = vec3(0.0);
  float clear = 1.0;
  for (int i = 0; i < STEPS && clear > 0.02; i++) {
    vec3 p = uEye + ray * (NEAR + (float(i) + grain) * stride);
    float mood;
    float gas = gasAt(p, true, mood);
    if (gas < 0.004) continue;
    float away = length(p);
    float unused;
    float shade = 1.1 * gasAt(p * 0.78, false, unused) + 0.9 * gasAt(p * 0.45, false, unused);
    float lit = 1.5 * exp(-2.7 * shade) / (0.07 + 3.4 * away * away);
    float blocked = 1.0 - exp(-gas * stride * 9.0);
    // Oxygen glows where gas is thin, hydrogen where it is dense, each in its own neighborhood.
    vec3 glow = mix(uThin, uDense, smoothstep(0.44, 0.58, mood + 0.12 * gas - 0.03));
    // Thick gas is mostly dark dust. It shines where the lamp reaches it, brightest along its rim.
    float rim = gas * (1.0 - gas) * 4.0;
    vec3 here = glow * (0.02 + 0.17 * rim) + (glow * (1.2 + 1.6 * rim) + 0.22 * uLamp) * uLamp * lit * (1.0 + uPush);
    light += clear * blocked * here;
    clear *= 1.0 - blocked;
  }
  vec4 now = vec4(light, clear);
  vec4 before = texture(uBefore, gl_FragCoord.xy / uPixels);
  color = mix(before, now, uFresh);
}`;

/**
 * Ribbons of light. Every strand is one moment of the song's waveform, bent into a figure in space.
 * Nothing is stored on the graphics chip but the sound: all points are worked out here.
 */
export const RIBBON_VERTEX = `${HEAD}
uniform sampler2D uWave;
uniform vec2 uPixels;
uniform float uFlow;
uniform float uHead;
uniform float uFraction;
uniform float uSwing;
uniform float uSpread;
uniform float uWidth;
uniform float uFigure[4];
uniform mat3 uCamera;
uniform vec3 uEye;
uniform vec3 uStart;
uniform vec3 uEnd;
const float ROWS = 64.0;
const float STRANDS = 64.0;
const float POINTS = ${RIBBON_POINTS}.0;
const float TAU = 6.2831853;
out float vAcross;
out vec3 vLight;

float waveAt(float u, float age) {
  float row = age * (ROWS - 3.0) + uFraction;
  float newer = texture(uWave, vec2(u, (mod(uHead - floor(row) + ROWS, ROWS) + 0.5) / ROWS)).r;
  float older = texture(uWave, vec2(u, (mod(uHead - floor(row) - 1.0 + ROWS, ROWS) + 0.5) / ROWS)).r;
  return mix(newer, older, fract(row));
}

vec3 pointAt(float u, float age, float k) {
  float t = uFlow;
  float turn = TAU * u;
  float fan = age * uSpread;
  // Closed figures run the wave there and back, so its ends always meet.
  float round_ = waveAt(0.2 + 0.45 * smoothstep(0.0, 1.0, abs(2.0 * u - 1.0)), age) * uSwing;
  vec3 result = vec3(0.0);
  if (uFigure[0] > 0.0) {
    float ends = sin(3.14159 * u);
    float w = waveAt(u, age) * uSwing * ends;
    float lean = u * 2.6 + t * 0.21 + k * 2.1;
    result += uFigure[0] * vec3(
      (u - 0.5) * 4.6,
      0.3 * sin(lean + fan * 1.1) + 0.13 * sin(u * 6.5 - t * 0.33 + k + fan * 1.9) + 0.34 * w,
      0.55 * cos(lean * 0.8 + fan * 1.4) + 0.2 * fan);
  }
  if (uFigure[1] > 0.0) {
    float r = 0.74 + 0.05 * k + 0.2 * round_ + 0.16 * fan * sin(turn * 2.0 + t * 0.4 + k * 2.0);
    vec3 ring = vec3(cos(turn), sin(turn), 0.0) * r;
    ring.z = 0.34 * sin(turn * 3.0 + t * 0.3 + k * 2.1 + fan) * (0.4 + fan);
    result += uFigure[1] * ring;
  }
  if (uFigure[2] > 0.0) {
    float a = turn * 1.0 + k * 0.35;
    float r = 2.0 + cos(3.0 * a + fan * 0.9 + t * 0.2);
    vec3 knot = vec3(r * cos(2.0 * a), r * sin(2.0 * a), 1.5 * sin(3.0 * a + fan * 0.9 + t * 0.2));
    result += uFigure[2] * knot * (0.29 + 0.055 * round_ + 0.012 * k);
  }
  if (uFigure[3] > 0.0) {
    float w = waveAt(u, age) * uSwing;
    float reach = 0.06 + 1.55 * u;
    float a = k * TAU / 3.0 - 2.6 * log(reach + 0.12) + t * 0.12 + fan * 0.55 * (0.3 + u);
    result += uFigure[3] * vec3(reach * cos(a), reach * sin(a),
      0.16 * sin(u * 7.0 + t * 0.3 + fan * 2.0) + 0.0) * (1.0 + 0.16 * w * u);
  }
  // Tall screens are narrow, so figures draw in a little to stay whole.
  float narrow = smoothstep(1.0, 0.55, uPixels.x / uPixels.y) * (1.0 - uFigure[0]);
  return result * (1.0 - 0.2 * narrow);
}

vec3 toScreen(vec3 p) {
  vec3 q = transpose(uCamera) * (p - uEye);
  float depth = max(0.15, q.z);
  return vec3(q.xy * 1.15 / depth * min(uPixels.x, uPixels.y), depth);
}

void main() {
  float k = float(gl_InstanceID / int(STRANDS));
  float age = float(gl_InstanceID % int(STRANDS)) / (STRANDS - 1.0);
  float u = float(gl_VertexID >> 1) / (POINTS - 1.0);
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float du = 1.0 / POINTS;
  vec3 here = toScreen(pointAt(u, age, k));
  vec3 next = toScreen(pointAt(u + du, age, k));
  vec2 along = next.xy - here.xy;
  vec2 across = normalize(vec2(-along.y, along.x) + 1e-5);
  float first = exp(-age * 30.0);
  float width = uWidth * (0.8 + 1.5 * first) * clamp(2.6 / here.z, 0.6, 2.2);
  gl_Position = vec4((here.xy + across * side * width) * 2.0 / uPixels, 0.0, 1.0);
  vAcross = side;

  // Strands bunch up where the ribbon folds, and light adds up there by itself, like real silk.
  vec3 tint = mix(uStart, uEnd, smoothstep(0.1, 0.9, 0.5 + 0.5 * sin(u * 4.4 + age * 1.6 + k * 1.7 + uFlow * 0.12)));
  float fade = pow(1.0 - age, 1.4) * 0.17 + first * 0.75;
  // Open figures dissolve at their ends.
  float open = uFigure[0] + uFigure[3];
  float ends = mix(1.0, smoothstep(0.0, 0.18, u) * smoothstep(1.0, 0.7, u), open);
  vLight = (tint * tint * 1.5 + first * 0.12) * fade * ends * clamp(3.4 / here.z - 0.35, 0.12, 2.0) * (k < 0.5 ? 1.0 : 0.6);
}`;

export const RIBBON = `${HEAD}
in float vAcross;
in vec3 vLight;
uniform float uGlow;
out vec4 color;
void main() {
  color = vec4(vLight * exp(-vAcross * vAcross * 3.5) * (1.0 - abs(vAcross)) * uGlow, 0.0);
}`;

/** Puts gas, stars and ribbons together, still in real, unlimited light. */
export const JOIN = `${HEAD}
uniform sampler2D uGas;
uniform sampler2D uRibbons;
uniform sampler2D uAura;
uniform vec2 uPixels;
uniform float uClock;
uniform float uBeat;
uniform float uSparkle;
uniform float uDensity;
uniform vec2 uDrift;
out vec4 color;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
/** Most stars are faint and a few are bright, as in a real sky. Hot ones are blue, cool ones amber. */
vec3 stars(vec2 p, float size) {
  vec2 cell = floor(p);
  float pick = hash(cell);
  if (pick < 0.6) return vec3(0.0);
  vec2 place = vec2(hash(cell + 3.1), hash(cell + 9.7)) * 0.7 + 0.15;
  float d = length(fract(p) - place) * size;
  float rank = pow(hash(cell + 5.3), 14.0);
  float twinkle = 0.8 + 0.2 * sin(uClock * (0.7 + 2.0 * pick) + pick * 900.0);
  vec3 tint = mix(vec3(1.0, 0.76, 0.55), vec3(0.62, 0.78, 1.0), hash(cell + 1.7));
  float dot_ = exp(-d * d * 1.3 / (0.6 + 2.2 * rank)) * (0.05 + 0.3 * hash(cell + 8.8) * hash(cell + 2.2) + 7.0 * rank);
  return tint * dot_ * twinkle;
}
void main() {
  vec2 at = gl_FragCoord.xy / uPixels;
  // Gas is painted small. A soft lens on the way up hides its pixels.
  vec4 gas = vec4(0.0);
  vec2 texel = 0.75 / vec2(textureSize(uGas, 0));
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    gas += texture(uGas, at + vec2(x, y) * texel) * float((2 - abs(x)) * (2 - abs(y))) / 16.0;
  }
  float small = min(uPixels.x, uPixels.y);
  vec2 view = (gl_FragCoord.xy - 0.5 * uPixels) / small;
  vec3 sky = stars((view + uDrift * 0.4) * 34.0, small / 34.0 / uDensity) +
             stars((view + uDrift) * 13.0 + 7.0, small / 13.0 / uDensity);
  vec3 light = vec3(0.0016, 0.0015, 0.004);
  light += sky * pow(gas.a, 2.5) * (0.9 + 1.4 * uSparkle);
  light += gas.rgb * (0.8 + 0.75 * uBeat);
  // Ribbons light up the gas they pass through.
  vec3 aura = texture(uAura, at).rgb;
  light += aura * (1.0 - gas.a) * (0.5 + 2.2 * gas.rgb / (0.15 + max(gas.r, max(gas.g, gas.b))));
  light += texture(uRibbons, at).rgb;
  // One broken pixel would spread through the glow and stay, so none gets past here.
  color = vec4(clamp(light, 0.0, 400.0), 1.0);
}`;

/** Halves a picture, softly. The first time, single very bright pixels are held back from flickering. */
export const SHRINK = `${HEAD}
uniform sampler2D uPicture;
uniform vec2 uTexel;
uniform vec2 uPixels;
uniform float uTame;
out vec4 color;
vec3 take(vec2 at) { return texture(uPicture, at).rgb; }
float calm(vec3 c) { return uTame > 0.5 ? 1.0 / (1.0 + max(c.r, max(c.g, c.b))) : 1.0; }
void main() {
  vec2 at = gl_FragCoord.xy / uPixels;
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    vec3 c = take(at + vec2(x, y) * uTexel * 1.35);
    float w = float((2 - abs(x)) * (2 - abs(y))) * calm(c);
    sum += c * w;
    total += w;
  }
  color = vec4(sum / total, 1.0);
}`;

/** Doubles a small blurred picture and adds it to the next sharper one. */
export const GROW = `${HEAD}
uniform sampler2D uPicture;
uniform vec2 uTexel;
uniform vec2 uPixels;
uniform float uShare;
out vec4 color;
void main() {
  vec2 at = gl_FragCoord.xy / uPixels;
  vec3 sum = vec3(0.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    sum += texture(uPicture, at + vec2(x, y) * uTexel).rgb * float((2 - abs(x)) * (2 - abs(y)));
  }
  color = vec4(sum / 16.0 * uShare, 1.0);
}`;

/** The camera: glow, then film. Turns unlimited light into what a screen can show. */
export const DEVELOP = `${HEAD}
uniform sampler2D uScene;
uniform sampler2D uGlow;
uniform vec2 uPixels;
uniform float uClock;
uniform float uBloom;
uniform float uExposure;
out vec4 color;
float hash(vec2 p) {
  p = fract(p * vec2(443.897, 441.423));
  p += dot(p, p.yx + 19.19);
  return fract((p.x + p.y) * p.x);
}
/** Film-like response: gentle shoulders, and very bright colors drift towards white. */
vec3 film(vec3 x) {
  x = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * x;
  x = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081);
  x = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * x;
  return clamp(x, 0.0, 1.0);
}
void main() {
  vec2 at = gl_FragCoord.xy / uPixels;
  vec3 light = mix(texture(uScene, at).rgb, texture(uGlow, at).rgb, uBloom);
  vec2 off = (at - 0.5) * vec2(1.0, uPixels.y / uPixels.x);
  light *= uExposure * (1.0 - 0.75 * dot(off, off));
  vec3 picture = pow(film(light), vec3(1.0 / 2.2));
  // Film grain, strongest in the mid-tones. It also stops smooth gas from showing bands.
  float grain = hash(gl_FragCoord.xy + fract(uClock) * 311.0) - 0.5;
  float bright = dot(picture, vec3(0.3, 0.59, 0.11));
  picture += grain * (0.012 + 0.035 * bright * (1.0 - bright));
  color = vec4(picture, 1.0);
}`;
