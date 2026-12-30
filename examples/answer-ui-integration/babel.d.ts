/** The workspace build uses Babel 7 without the optional type package. */
declare module '@babel/core' {
  export function transformAsync(
    source: string,
    options: {
      filename: string;
      babelrc: false;
      configFile: false;
      plugins: (typeof import('@angular/compiler-cli/linker/babel').default)[];
    }
  ): Promise<{ code?: string | null } | null>;
}
