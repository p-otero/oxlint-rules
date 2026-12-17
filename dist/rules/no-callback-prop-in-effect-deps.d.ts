export declare const TypeVerdict: {
    readonly function: "function";
    readonly other: "other";
};
export type TypeVerdict = (typeof TypeVerdict)[keyof typeof TypeVerdict] | undefined;
declare const _default: import("@oxlint/plugins").Rule;
export default _default;
