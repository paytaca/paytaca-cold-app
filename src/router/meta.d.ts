import 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    title?: string;
    back?: string | boolean;
    nav?: boolean;
    hideLock?: boolean;
    public?: boolean;
    sensitiveScreen?: boolean;
  }
}
