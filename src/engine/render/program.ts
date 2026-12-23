/** Compiles a shader, full-screen unless told otherwise, and makes it current. Returns a lookup for its uniforms. */
export function useProgram(
  gl: WebGL2RenderingContext,
  fragment: string,
  vertex = FULL_SCREEN,
): (name: string) => WebGLUniformLocation | null {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      throw new Error(`Shader failed: ${gl.getShaderInfoLog(shader)}`);
    }
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());
  return (name) => gl.getUniformLocation(program, name);
}

const FULL_SCREEN = `#version 300 es
void main() {
  // One triangle big enough to cover the screen.
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;
