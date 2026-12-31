import { defineConfig } from 'vite';

// シェーダーは文字列なので、圧縮してもコメントが残る。公開版からは落とす
const stripShaderComments = {
  name: 'strip-shader-comments',
  apply: 'build',
  transform(code, id) {
    if (!/\/src\/\w+\.js$/.test(id)) return null;
    return { code: code.replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, ''), map: null };
  },
};

export default defineConfig({
  base: './',
  plugins: [stripShaderComments],
  build: { target: 'es2022', assetsInlineLimit: 100000, chunkSizeWarningLimit: 800 },
});
