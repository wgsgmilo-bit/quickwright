/**
 * WebGL compatibility shim for PixiJS 8.6.
 *
 * Pixi enables `WEBGL_provoking_vertex` on WebGL2 when it is available and calls
 * `provokingVertexWEBGL(FIRST_VERTEX_CONVENTION_WEBGL)` during context startup.
 * On some ANGLE / SwiftShader builds that call puts the context into a broken
 * state: the first shader program fails validation and the context is lost, so
 * the stage stays empty. First-vertex convention is already the WebGL default,
 * so hiding the extension is harmless and keeps rendering working everywhere.
 */
const proto = typeof WebGL2RenderingContext !== 'undefined' ? (WebGL2RenderingContext.prototype as unknown as Record<string, unknown>) : null;

if (proto && !proto.__qwProvokingVertexPatched) {
  const original = proto.getExtension as (name: string) => unknown;
  proto.getExtension = function (this: WebGL2RenderingContext, name: string) {
    if (name === 'WEBGL_provoking_vertex') return null;
    return original.call(this, name);
  };
  proto.__qwProvokingVertexPatched = true;
}

export {};
