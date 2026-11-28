// draco3dgltf ships no types; only the decoder factory is used (KHR_draco_mesh_compression input).
declare module 'draco3dgltf' {
  export function createDecoderModule(options?: object): Promise<unknown>;
  export function createEncoderModule(options?: object): Promise<unknown>;
}
