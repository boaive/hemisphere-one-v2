import type { Camera, Material, Object3D, WebGLRenderer } from 'three';

/**
 * `renderer.compileAsync`, safe on three 0.169. That version polls each
 * material's program and throws (uncaught, from a timer) when a material is
 * disposed before its program reports ready, as happens when a scene
 * unmounts mid-compile; newer three skips those. Same contract: resolves
 * once every program built for `scene` is ready, or is gone.
 */
export function compileAsync(gl: WebGLRenderer, scene: Object3D, camera: Camera): Promise<Object3D> {
  const pending = gl.compile(scene, camera) as unknown as Set<Material>;
  const props = (gl as unknown as { properties: { get(m: Material): { currentProgram?: { isReady(): boolean } } } }).properties;
  const parallel = gl.extensions.get('KHR_parallel_shader_compile') !== null;
  return new Promise((resolve) => {
    const check = () => {
      pending.forEach((m) => {
        const program = props.get(m)?.currentProgram;
        if (!program || program.isReady()) pending.delete(m);
      });
      if (pending.size === 0) resolve(scene);
      else setTimeout(check, 10);
    };
    if (parallel) check();
    else setTimeout(check, 10);
  });
}
