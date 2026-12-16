declare const $metrix: {
  readonly platform?: string;
  caniuse?(name: string): Promise<boolean>;
  system(command: "app.locale"): Promise<string>;
  secret(key: string): string;
  settings: { open(options: { section: "inputs" }): Promise<void> };
  invalidate(): void;
  notify(title: string, body: string): void;
  openURL(url: string): void;
};
declare function matchMedia(query: string): {
  matches: boolean;
  addEventListener?(type: "change", listener: () => void): void;
  removeEventListener?(type: "change", listener: () => void): void;
};

declare module "*.png?inline" {
  const uri: string;
  export default uri;
}
