export class OutOfGamutPipeline {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject | null;

  private locations: {
    matrix: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    zebraScale: WebGLUniformLocation | null;
    zebraSpeed: WebGLUniformLocation | null;
    zebraColor: WebGLUniformLocation | null;
    tacThreshold: WebGLUniformLocation | null;
    useMaskTexture: WebGLUniformLocation | null;
    imageTexture: WebGLUniformLocation | null;
    gamutMaskTexture: WebGLUniformLocation | null;
  };

  private quadBuffer: WebGLBuffer | null;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = this.createProgram();
    this.vao = null;

    this.locations = {
      matrix: gl.getUniformLocation(this.program, 'u_matrix'),
      time: gl.getUniformLocation(this.program, 'u_time'),
      zebraScale: gl.getUniformLocation(this.program, 'u_zebraScale'),
      zebraSpeed: gl.getUniformLocation(this.program, 'u_zebraSpeed'),
      zebraColor: gl.getUniformLocation(this.program, 'u_zebraColor'),
      tacThreshold: gl.getUniformLocation(this.program, 'u_tacThreshold'),
      useMaskTexture: gl.getUniformLocation(this.program, 'u_useMaskTexture'),
      imageTexture: gl.getUniformLocation(this.program, 'u_imageTexture'),
      gamutMaskTexture: gl.getUniformLocation(this.program, 'u_gamutMaskTexture'),
    };

    this.quadBuffer = this.createQuad();
  }

  public bindUniforms(
    transformMatrix: Float32Array,
    timeSeconds: number,
    options?: {
      zebraScale?: number;
      zebraSpeed?: number;
      zebraColor?: [number, number, number];
      tacThreshold?: number;
    },
  ) {
    const gl = this.gl;
    gl.useProgram(this.program);
    const loc = this.locations;
    gl.uniformMatrix3fv(loc.matrix, false, transformMatrix);
    gl.uniform1f(loc.time, timeSeconds);
    gl.uniform1f(loc.zebraScale, options?.zebraScale ?? 0.12);
    gl.uniform1f(loc.zebraSpeed, options?.zebraSpeed ?? 30.0);
    gl.uniform3f(loc.zebraColor, ...(options?.zebraColor ?? [1.0, 0.0, 0.498]));
    gl.uniform1f(loc.tacThreshold, options?.tacThreshold ?? 3.0);
  }

  public renderToTexture(
    inputTexture: WebGLTexture,
    width: number,
    height: number,
  ): WebGLTexture {
    const gl = this.gl;

    const outputTexture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, outputTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, outputTexture, 0);

    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inputTexture);
    gl.uniform1i(this.locations.imageTexture, 0);
    gl.uniform1i(this.locations.useMaskTexture, 0);

    this.drawQuad();

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);

    return outputTexture;
  }

  public renderFullscreen(
    inputTexture: WebGLTexture,
    gamutMaskTexture: WebGLTexture | null,
  ) {
    const gl = this.gl;
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inputTexture);
    gl.uniform1i(this.locations.imageTexture, 0);

    if (gamutMaskTexture) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, gamutMaskTexture);
      gl.uniform1i(this.locations.gamutMaskTexture, 1);
      gl.uniform1i(this.locations.useMaskTexture, 1);
    } else {
      gl.uniform1i(this.locations.useMaskTexture, 0);
    }

    this.drawQuad();
  }

  private drawQuad() {
    const gl = this.gl;
    if (this.vao) {
      gl.bindVertexArray(this.vao);
    }
    if (this.quadBuffer) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);

      const aPos = gl.getAttribLocation(this.program, 'a_position');
      const aTex = gl.getAttribLocation(this.program, 'a_texCoord');

      if (aPos >= 0) {
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
      }
      if (aTex >= 0) {
        gl.enableVertexAttribArray(aTex);
        gl.vertexAttribPointer(aTex, 2, gl.FLOAT, false, 16, 8);
      }
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private createQuad(): WebGLBuffer | null {
    const gl = this.gl;
    const buf = gl.createBuffer();
    if (!buf) return null;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        -1, -1, 0, 0,
         1, -1, 1, 0,
        -1,  1, 0, 1,
         1,  1, 1, 1,
      ]),
      gl.STATIC_DRAW,
    );
    return buf;
  }

  private createProgram(): WebGLProgram {
    const gl = this.gl;
    const vSrc = `#version 300 es
precision highp float;
in vec2 a_position;
in vec2 a_texCoord;
uniform mat3 u_matrix;
out vec2 v_texCoord;
void main() {
    vec3 position = u_matrix * vec3(a_position, 1.0);
    gl_Position = vec4(position.xy, 0.0, 1.0);
    v_texCoord = a_texCoord;
}`;
    const fSrc = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_imageTexture;
uniform sampler2D u_gamutMaskTexture;
uniform int u_useMaskTexture;
uniform float u_tacThreshold;
uniform float u_time;
uniform float u_zebraScale;
uniform float u_zebraSpeed;
uniform vec3 u_zebraColor;
out vec4 fragColor;
float calculateTAC(vec3 rgb) {
    float k = 1.0 - max(max(rgb.r, rgb.g), rgb.b);
    if (k >= 0.999) return 1.0;
    float c = (1.0 - rgb.r - k) / (1.0 - k);
    float m = (1.0 - rgb.g - k) / (1.0 - k);
    float y = (1.0 - rgb.b - k) / (1.0 - k);
    return c + m + y + k;
}
void main() {
    vec4 texColor = texture(u_imageTexture, v_texCoord);
    bool isOog = false;
    if (u_useMaskTexture == 1) {
        float oogMask = texture(u_gamutMaskTexture, v_texCoord).r;
        isOog = oogMask > 0.5;
    } else {
        float tac = calculateTAC(texColor.rgb);
        isOog = (tac > u_tacThreshold || texColor.r > 1.0 || texColor.g > 1.0 || texColor.b > 1.0);
    }
    if (isOog) {
        float pos = (gl_FragCoord.x + gl_FragCoord.y + u_time * u_zebraSpeed) * u_zebraScale;
        float pattern = sin(pos);
        float delta = fwidth(pattern);
        float stripe = smoothstep(-delta, delta, pattern);
        vec3 zebraPattern = mix(u_zebraColor, vec3(0.05, 0.05, 0.08), stripe);
        vec3 blendedRgb = mix(texColor.rgb, zebraPattern, 0.75);
        fragColor = vec4(blendedRgb, texColor.a);
    } else {
        fragColor = texColor;
    }
}`;

    const vShader = gl.createShader(gl.VERTEX_SHADER)!;
    gl.shaderSource(vShader, vSrc);
    gl.compileShader(vShader);
    if (!gl.getShaderParameter(vShader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(vShader);
      gl.deleteShader(vShader);
      throw new Error(`OOG vertex shader compile failed: ${log}`);
    }

    const fShader = gl.createShader(gl.FRAGMENT_SHADER)!;
    gl.shaderSource(fShader, fSrc);
    gl.compileShader(fShader);
    if (!gl.getShaderParameter(fShader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(fShader);
      gl.deleteShader(vShader);
      gl.deleteShader(fShader);
      throw new Error(`OOG fragment shader compile failed: ${log}`);
    }

    const prog = gl.createProgram()!;
    gl.attachShader(prog, vShader);
    gl.attachShader(prog, fShader);
    gl.linkProgram(prog);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const vsLog = gl.getShaderInfoLog(vShader);
      const fsLog = gl.getShaderInfoLog(fShader);
      const progLog = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      gl.deleteShader(vShader);
      gl.deleteShader(fShader);
      throw new Error(`OOG shader link failed (vs:${vsLog}, fs:${fsLog}, prog:${progLog})`);
    }

    gl.deleteShader(vShader);
    gl.deleteShader(fShader);
    return prog;
  }

  public dispose() {
    this.gl.deleteProgram(this.program);
    if (this.quadBuffer) this.gl.deleteBuffer(this.quadBuffer);
    if (this.vao) this.gl.deleteVertexArray(this.vao);
  }
}
