import fragmentSource from './earth.frag.glsl?raw';
import vertexSource from './earth.vert.glsl?raw';
import type { Camera } from './camera';
import { loadPicture, type Box, type Patch } from './detailPatch';
import type { Vec } from './vectors';

const TEXTURE_NAMES = ['uDay', 'uNight', 'uPatchDay', 'uPatchNight'] as const;
type TextureName = (typeof TEXTURE_NAMES)[number];

export interface EarthRenderer {
  resize: (width: number, height: number) => void;
  draw: (camera: Camera, sun: Vec) => void;
  setPatch: (patch: Patch) => void;
  /** Eases the sharper patch in; call it once a frame with the time passed. */
  advance: (elapsedMs: number) => void;
  dispose: () => void;
}

const PATCH_FADE_MS = 900;

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? 'The Earth shader did not compile');
  }
  return shader;
}

function buildProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'The Earth shader did not link');
  }
  return program;
}

/** Draws Earth from orbit. Returns null where WebGL 2 is not available. */
export function createEarthRenderer(
  canvas: HTMLCanvasElement,
  onReady: () => void,
): EarthRenderer | null {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) return null;

  const program = buildProgram(gl);
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());
  const at = (name: string) => gl.getUniformLocation(program, name);
  const uniforms = {
    size: at('uSize'),
    camera: at('uCamera'),
    forward: at('uForward'),
    right: at('uRight'),
    up: at('uUp'),
    perPixel: at('uPerPixel'),
    sun: at('uSun'),
    patchBox: at('uPatchBox'),
    patchShown: at('uPatchShown'),
  };

  const sharpen = gl.getExtension('EXT_texture_filter_anisotropic');
  const textures = new Map<TextureName, WebGLTexture>();
  TEXTURE_NAMES.forEach((name, unit) => {
    const texture = gl.createTexture()!;
    textures.set(name, texture);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const black = new Uint8Array([0, 0, 0, 255]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, black);
    gl.uniform1i(at(name), unit);
  });

  const upload = (name: TextureName, image: HTMLImageElement) => {
    const wrap = name === 'uDay' || name === 'uNight' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.activeTexture(gl.TEXTURE0 + TEXTURE_NAMES.indexOf(name));
    gl.bindTexture(gl.TEXTURE_2D, textures.get(name)!);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (sharpen) gl.texParameterf(gl.TEXTURE_2D, sharpen.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  };

  let disposed = false;
  let patchBox: Box = [0, 0, 1, 1];
  let has = { day: 0, night: 0 };
  let shown = 0;

  const base = import.meta.env.BASE_URL;
  void Promise.all([loadPicture(`${base}earth/day.jpg`), loadPicture(`${base}earth/night.jpg`)])
    .then(([day, night]) => {
      if (disposed) return;
      upload('uDay', day);
      upload('uNight', night);
      onReady();
    })
    .catch(() => {});

  return {
    resize(width, height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    },
    draw(camera, sun) {
      const ratio = canvas.height / camera.height;
      gl.uniform2f(uniforms.size, canvas.width, canvas.height);
      gl.uniform3fv(uniforms.camera, camera.position);
      gl.uniform3fv(uniforms.forward, camera.forward);
      gl.uniform3fv(uniforms.right, camera.right);
      gl.uniform3fv(uniforms.up, camera.up);
      gl.uniform1f(uniforms.perPixel, camera.perPixel / ratio);
      gl.uniform3fv(uniforms.sun, sun);
      gl.uniform4fv(uniforms.patchBox, patchBox);
      gl.uniform2f(uniforms.patchShown, has.day * shown, has.night * shown);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    setPatch(patch) {
      if (disposed) return;
      if (patch.day) upload('uPatchDay', patch.day);
      if (patch.night) upload('uPatchNight', patch.night);
      patchBox = patch.box;
      has = { day: patch.day ? 1 : 0, night: patch.night ? 1 : 0 };
      shown = 0;
    },
    advance(elapsedMs) {
      shown = Math.min(1, shown + elapsedMs / PATCH_FADE_MS);
    },
    dispose() {
      disposed = true;
      textures.forEach((texture) => gl.deleteTexture(texture));
      gl.deleteProgram(program);
    },
  };
}
