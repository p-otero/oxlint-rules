export declare const DependencyType: {
    readonly core: "core";
    readonly local: "local";
    readonly npm: "npm";
};
export type DependencyType = (typeof DependencyType)[keyof typeof DependencyType];
declare const _default: import("@oxlint/plugins").Rule;
export default _default;
