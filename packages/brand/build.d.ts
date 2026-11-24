/** Types for build.js: the brand's Vite plugin and Astro integration (CR-120). */
interface BrandResponse {
  setHeader(name: string, value: string): void;
  end(body: string): void;
}
interface BrandDevServer {
  middlewares: {
    use(path: string, handler: (request: unknown, response: BrandResponse) => void): void;
  };
}
interface EmittedAsset {
  type: "asset";
  fileName: string;
  source: string;
}

export declare const FAVICON_PATH: string;
export declare function iconSvg(): string;
export declare function checkBrand(): void;
export declare function brandVite(): {
  name: string;
  configureServer(server: BrandDevServer): void;
  transformIndexHtml: { order: "pre"; handler(html: string): string };
  generateBundle(this: { emitFile(file: EmittedAsset): string }): void;
};
export declare function brandAstro(): {
  name: string;
  hooks: {
    "astro:server:setup": (options: { server: BrandDevServer }) => void;
    "astro:build:done": (options: { dir: URL }) => Promise<void>;
  };
};
