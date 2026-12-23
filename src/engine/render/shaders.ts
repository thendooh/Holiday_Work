export const FRAGMENT = `#version 300 es
precision highp float;

uniform sampler2D uClip;
uniform vec2 uPixels;     // Frame size in pixels.
uniform vec2 uSize;       // Clip size in frame heights.
uniform vec4 uFrom;       // Camera as the shutter opens: x, y, log zoom, angle.
uniform vec4 uTo;         // ...and as it closes.
uniform int uSamples;     // Enough to smear the movement smoothly.
uniform float uDetail;    // Mip level at which one texel is about one pixel.
uniform float uOpacity;
uniform float uFlash;
uniform float uRgb;
out vec4 color;

// Reflects the clip at its edges, over and over, so there is always picture. Further out it goes
// softer and a touch darker, which reads as out-of-focus background and not as a kaleidoscope.
vec3 mirrorTile(vec2 at, vec2 scatter) {
  vec2 beyond = max(abs(at - 0.5) - 0.5, 0.0) * uSize;
  float outside = length(beyond);
  at += scatter * min(outside * 0.6, 0.06) / uSize;
  vec2 mirrored = 1.0 - abs(mod(at, 2.0) - 1.0);
  vec3 picture = textureLod(uClip, mirrored, uDetail + min(outside * 60.0, 5.0)).rgb;
  return picture * (1.0 - 0.2 * smoothstep(0.0, 0.35, outside));
}

void main() {
  float aspect = uPixels.x / uPixels.y;
  vec2 view = (gl_FragCoord.xy - 0.5 * uPixels) / uPixels.y;
  view.y = -view.y;
  // Fine noise turns the gaps between blur samples into soft grain.
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));

  // Only pixels past the clip's edge pay for the soft scatter there. It costs most of the frame time
  // on slow phones.
  vec4 halfway = mix(uFrom, uTo, 0.5);
  vec2 aim = (mat2(cos(halfway.w), sin(halfway.w), -sin(halfway.w), cos(halfway.w)) * view *
    exp(-halfway.z) + halfway.xy * vec2(aspect, 1.0)) / uSize;
  bool pastEdge = max(abs(aim.x), abs(aim.y)) > 0.5;
  int samples = pastEdge ? max(uSamples, 10) : uSamples;

  vec3 sum = vec3(0.0);
  for (int i = 0; i < samples; i++) {
    vec4 camera = mix(uFrom, uTo, (float(i) + noise) / float(samples));
    float c = cos(camera.w);
    float s = sin(camera.w);
    vec2 point = mat2(c, s, -s, c) * view * exp(-camera.z) + camera.xy * vec2(aspect, 1.0);
    vec2 at = point / uSize + 0.5;
    float turn = 2.39996 * (float(i) + 6.0 * noise);
    vec2 scatter = vec2(cos(turn), sin(turn)) * sqrt((float(i) + 0.5) / float(samples));
    vec3 picture = mirrorTile(at, scatter);
    if (uRgb > 0.0) {
      vec2 split = vec2(uRgb, 0.0) / uSize;
      picture.r = mirrorTile(at - split, scatter).r;
      picture.b = mirrorTile(at + split, scatter).b;
    }
    // Averaging squared values keeps bright streaks bright, as light on film does.
    sum += picture * picture;
  }
  vec3 result = sqrt(sum / float(samples));

  if (uFlash > 0.0) {
    // Nearby light strengthens the flash, as it does on film.
    float c = cos(uTo.w);
    float s = sin(uTo.w);
    vec2 point = mat2(c, s, -s, c) * view * exp(-uTo.z) + uTo.xy * vec2(aspect, 1.0);
    vec2 at = 1.0 - abs(mod(point / uSize + 0.5, 2.0) - 1.0);
    vec3 near = textureLod(uClip, at, uDetail + 5.0).rgb;
    float lit = smoothstep(0.45, 0.95, dot(near, vec3(0.299, 0.587, 0.114)));

    // Faces come first. Brighten by the strongest channel and move all three together, so a skin
    // tone keeps its own mix of colors. The curve flattens before white, so nothing bleaches, and
    // light is never added on top, which would turn deep skin grey.
    float peak = max(max(result.r, result.g), max(result.b, 0.001));
    float push = min(0.8, uFlash * (1.5 + 0.8 * lit));
    result *= (peak + push * peak * (1.0 - peak)) / peak;
    // Only a breath of warmth. More would tint faces.
    result *= mix(vec3(1.0), vec3(1.0, 0.985, 0.94), uFlash);
  }
  color = vec4(result, uOpacity);
}`;
