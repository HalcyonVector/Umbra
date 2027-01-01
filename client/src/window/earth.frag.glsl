#version 300 es
// Earth from the station: for each pixel, follow the line of sight to the
// ground or past the edge, then light it by the sun's real position.
precision highp float;

uniform vec2 uSize;
uniform vec3 uCamera;
uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uPerPixel;
uniform vec3 uSun;
uniform sampler2D uDay;
uniform sampler2D uNight;
uniform sampler2D uPatchDay;
uniform sampler2D uPatchNight;
// West, south, east, north of the sharper patch, in degrees.
uniform vec4 uPatchBox;
uniform vec2 uPatchShown;

out vec4 colour;

const float PI = 3.141592653589793;
const vec3 SPACE = vec3(0.020, 0.027, 0.043);
const float AIR_HEIGHT = 0.0042;

vec3 groundColour(vec3 place) {
  float lat = degrees(asin(clamp(place.z, -1.0, 1.0)));
  float lon = degrees(atan(place.y, place.x));
  vec2 uv = vec2(lon / 360.0 + 0.5, 0.5 - lat / 180.0);
  vec2 dx = dFdx(uv);
  vec2 dy = dFdy(uv);
  // At the date line the longitude jumps a full turn between two pixels.
  dx.x -= round(dx.x);
  dy.x -= round(dy.x);
  vec3 day = textureGrad(uDay, uv, dx, dy).rgb;
  vec3 night = textureGrad(uNight, uv, dx, dy).rgb;

  vec2 span = uPatchBox.zw - uPatchBox.xy;
  vec2 inBox = vec2(lon - uPatchBox.x, uPatchBox.w - lat) / span;
  vec2 toBox = vec2(360.0, 180.0) / span;
  vec2 edge = smoothstep(vec2(0.0), vec2(0.06), inBox) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - inBox);
  float inside = edge.x * edge.y;
  day = mix(day, textureGrad(uPatchDay, inBox, dx * toBox, dy * toBox).rgb, inside * uPatchShown.x);
  night = mix(night, textureGrad(uPatchNight, inBox, dx * toBox, dy * toBox).rgb, inside * uPatchShown.y);

  float sun = dot(place, uSun);
  float daylight = smoothstep(-0.06, 0.2, sun);
  float dusk = exp(-pow(sun - 0.02, 2.0) / 0.006);
  float lights = max(0.0, (night.r + night.g + night.b) / 3.0 - 0.133) / 0.867;
  vec3 lit = day * (daylight * (0.5 + 1.0 * max(0.0, sun)) + 0.07 * vec3(0.7, 0.9, 1.5));
  lit += (1.0 - daylight) * min(vec3(1.0), lights * 2.0 * vec3(1.25, 1.0, 0.62));
  return lit + dusk * vec3(0.10, 0.043, 0.016);
}

void main() {
  vec2 offset = (gl_FragCoord.xy - uSize * 0.5) * uPerPixel;
  vec3 ray = normalize(uForward + uRight * offset.x + uUp * offset.y);
  float along = dot(uCamera, ray);
  float gap = along * along - dot(uCamera, uCamera) + 1.0;
  bool ground = gap > 0.0 && along < 0.0;

  // Sampled for every pixel, sky included, so the texture steps stay valid at the edge.
  vec3 meets = uCamera + ray * (-along - sqrt(max(gap, 0.0)));
  vec3 place = normalize(meets);
  vec3 surface = groundColour(place);

  if (ground) {
    float sun = dot(place, uSun);
    float haze = pow(1.0 + dot(ray, place), 5.0);
    float air = smoothstep(-0.2, 0.35, sun);
    float dusk = exp(-pow(sun + 0.03, 2.0) / 0.012);
    vec3 glow = vec3(0.235, 0.49, 0.88) * air + vec3(0.745, 0.36, 0.157) * dusk * 0.55;
    glow += vec3(0.02, 0.05, 0.04);
    colour = vec4(surface * (1.0 - haze * 0.55) + haze * glow, 1.0);
    return;
  }

  vec3 nearest = uCamera + ray * max(0.0, -along);
  float height = length(nearest) - 1.0;
  float sun = dot(normalize(nearest), uSun);
  float air = smoothstep(-0.22, 0.3, sun);
  float dusk = exp(-pow(sun + 0.04, 2.0) / 0.012);
  float thin = exp(-height / AIR_HEIGHT);
  float low = exp(-height / (AIR_HEIGHT * 0.35));
  vec3 sky = SPACE + thin * air * vec3(0.275, 0.55, 1.0);
  sky += thin * dusk * vec3(0.235, 0.275, 0.47) + low * dusk * vec3(0.92, 0.47, 0.176);
  // The faint green airglow that outlines Earth at night.
  sky += exp(-pow((height - 0.0145) / 0.003, 2.0)) * (1.0 - air) * vec3(0.03, 0.085, 0.045);
  colour = vec4(sky, 1.0);
}
