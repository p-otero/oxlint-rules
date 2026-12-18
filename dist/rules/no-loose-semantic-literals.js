import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { defineRule } from "@oxlint/plugins";
import { parseSync, visitorKeys } from "oxc-parser";
import { projectPath } from "../paths.js";
const SOURCE_FILE = /\.[cm]?[jt]sx?$/u;
const TEST_FILE = /\.test\.[cm]?[jt]sx?$/u;
const CONST_ASSERTION = /\bas\s+const\b/u;
const KEY_UTILITY_TYPES = new Set(["Pick", "Omit"]);
const ELEMENT_TYPES = /^(ComponentProps(WithRef|WithoutRef)?|HTMLAttributes|DetailedHTMLProps|ElementRef|ComponentRef)$/u;
const ELEMENT_MAPS = /^(IntrinsicElements|HTMLElementTagNameMap|SVGElementTagNameMap|MathMLElementTagNameMap|HTMLElementDeprecatedTagNameMap)$/u;
const COMPARISON_OPERATORS = new Set(["==", "===", "!=", "!=="]);
const DEFAULT_SKIP_DIRECTORIES = [
    ".git",
    "node_modules",
    "dist",
    "build",
    ".next",
    "out",
    "coverage",
    "fixtures",
    "e2e",
];
const DEFAULT_TEST_DIRECTORIES = ["test"];
const isNode = (value) => {
    return (typeof value === "object" &&
        value !== null &&
        typeof value.type === "string");
};
const isStringLiteral = (node) => node?.type === "Literal" && typeof node.value === "string";
const normalizeOptions = (options) => ({
    roots: options.roots ?? ["."],
    skipDirectories: options.skipDirectories ?? DEFAULT_SKIP_DIRECTORIES,
    testDirectories: options.testDirectories ?? DEFAULT_TEST_DIRECTORIES,
});
const normalizeRoot = (root) => root.replace(/^\.\//u, "").replace(/\/$/u, "");
function inScope(relativePath, options) {
    const matching = options.roots
        .map(normalizeRoot)
        .find((root) => root === "." ||
        root === "" ||
        relativePath === root ||
        relativePath.startsWith(`${root}/`));
    if (matching === undefined)
        return false;
    const nested = matching === "." || matching === ""
        ? relativePath
        : relativePath.slice(matching.length + 1);
    const segments = nested.split("/");
    const fileName = segments.pop();
    if (fileName === undefined || !SOURCE_FILE.test(fileName))
        return false;
    if (segments.some((segment) => options.skipDirectories.includes(segment))) {
        return false;
    }
    const inTestDirectory = segments.some((segment) => options.testDirectories.includes(segment));
    return !inTestDirectory || TEST_FILE.test(fileName);
}
function walk(node, visit) {
    if (!isNode(node))
        return;
    visit(node);
    for (const key of visitorKeys[node.type] ?? []) {
        const child = node[key];
        if (Array.isArray(child)) {
            for (const item of child)
                walk(item, visit);
        }
        else {
            walk(child, visit);
        }
    }
}
function isConstAssertion(init) {
    if (!isNode(init) || init.type !== "TSAsExpression")
        return false;
    const annotation = init.typeAnnotation;
    if (!isNode(annotation) || annotation.type !== "TSTypeReference") {
        return false;
    }
    const typeName = annotation.typeName;
    return (isNode(typeName) &&
        typeName.type === "Identifier" &&
        typeName.name === "const" &&
        !annotation.typeArguments);
}
function declarators(statement) {
    if (statement.type !== "VariableDeclaration")
        return [];
    if (!Array.isArray(statement.declarations))
        return [];
    return statement.declarations.filter(isNode);
}
function declaredName(declarator) {
    const id = declarator.id;
    return isNode(id) && id.type === "Identifier" && typeof id.name === "string"
        ? id.name
        : undefined;
}
function listedExports(body) {
    const names = new Set();
    for (const statement of body) {
        if (!isNode(statement) ||
            statement.type !== "ExportNamedDeclaration" ||
            statement.source ||
            !Array.isArray(statement.specifiers)) {
            continue;
        }
        for (const specifier of statement.specifiers) {
            if (!isNode(specifier) || !isNode(specifier.local))
                continue;
            const local = specifier.local;
            if (local.type === "Identifier" && typeof local.name === "string") {
                names.add(local.name);
            }
        }
    }
    return names;
}
function exportedConstInitializers(program) {
    const initializers = [];
    if (!Array.isArray(program.body))
        return initializers;
    const listed = listedExports(program.body);
    for (const statement of program.body) {
        if (!isNode(statement))
            continue;
        const exported = statement.type === "ExportNamedDeclaration";
        const declaration = exported ? statement.declaration : statement;
        if (!isNode(declaration))
            continue;
        for (const declarator of declarators(declaration)) {
            const name = declaredName(declarator);
            if (!exported && (name === undefined || !listed.has(name)))
                continue;
            if (isConstAssertion(declarator.init))
                initializers.push(declarator.init);
        }
    }
    return initializers;
}
function listSourceFiles(directory, options) {
    const files = [];
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const entryPath = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            if (!options.skipDirectories.includes(entry.name)) {
                files.push(...listSourceFiles(entryPath, options));
            }
        }
        else if (inScope(projectPath(entryPath), options)) {
            files.push(entryPath);
        }
    }
    return files;
}
const valuesByFile = new Map();
function fileValues(file) {
    const cached = valuesByFile.get(file);
    if (cached !== undefined)
        return cached;
    const source = readFileSync(file, "utf8");
    const values = [];
    if (CONST_ASSERTION.test(source)) {
        const parsed = parseSync(file, source);
        for (const initializer of exportedConstInitializers(parsed.program)) {
            walk(initializer.expression, (node) => {
                if (isStringLiteral(node))
                    values.push(node.value);
            });
        }
    }
    valuesByFile.set(file, values);
    return values;
}
const semanticValuesByOptions = new Map();
function semanticValues(options) {
    const key = JSON.stringify([
        process.cwd(),
        options.roots,
        options.skipDirectories,
        options.testDirectories,
    ]);
    const cached = semanticValuesByOptions.get(key);
    if (cached !== undefined)
        return cached;
    const values = new Set();
    for (const root of options.roots) {
        const directory = path.resolve(process.cwd(), root);
        if (!existsSync(directory))
            continue;
        for (const file of listSourceFiles(directory, options)) {
            for (const value of fileValues(file))
                values.add(value);
        }
    }
    semanticValuesByOptions.set(key, values);
    return values;
}
const isTypeofOperand = (node) => node.type === "UnaryExpression" && node.operator === "typeof";
const lastName = (name) => {
    if (name.type === "Identifier")
        return name.name;
    if (name.type === "TSQualifiedName")
        return name.right.name;
    return undefined;
};
function namesElement(node) {
    let child = node;
    let parent = node.parent;
    while (parent?.type === "TSUnionType") {
        child = parent;
        parent = parent.parent;
    }
    if (parent?.type === "TSIndexedAccessType" &&
        parent.indexType === child &&
        parent.objectType.type === "TSTypeReference") {
        const name = lastName(parent.objectType.typeName);
        return name !== undefined && ELEMENT_MAPS.test(name);
    }
    if (parent?.type !== "TSTypeParameterInstantiation")
        return false;
    const reference = parent.parent;
    if (reference?.type !== "TSTypeReference")
        return false;
    const name = lastName(reference.typeName);
    return name !== undefined && ELEMENT_TYPES.test(name);
}
function namesUtilityKey(node) {
    let child = node;
    let parent = node.parent;
    while (parent?.type === "TSUnionType") {
        child = parent;
        parent = parent.parent;
    }
    if (parent?.type !== "TSTypeParameterInstantiation")
        return false;
    const reference = parent.parent;
    return (reference?.type === "TSTypeReference" &&
        reference.typeName.type === "Identifier" &&
        KEY_UTILITY_TYPES.has(reference.typeName.name) &&
        parent.params[1] === child);
}
export default defineRule({
    meta: {
        type: "problem",
        docs: {
            description: "Semantic strings come from exported `as const` objects, not literals or literal unions.",
        },
        schema: [
            {
                type: "object",
                properties: {
                    roots: { type: "array", items: { type: "string" } },
                    skipDirectories: { type: "array", items: { type: "string" } },
                    testDirectories: { type: "array", items: { type: "string" } },
                },
                additionalProperties: false,
            },
        ],
    },
    create(context) {
        const options = normalizeOptions((context.options[0] ?? {}));
        if (!inScope(projectPath(context.filename), options))
            return {};
        const values = semanticValues(options);
        let constantRanges = [];
        const insideConstant = (node) => constantRanges.some(([start, end]) => node.start >= start && node.end <= end);
        const reportLoose = (literal) => {
            if (literal.parent?.type === "TSLiteralType" &&
                literal.parent.parent?.type === "TSIndexedAccessType") {
                return;
            }
            if (!values.has(literal.value) || insideConstant(literal))
                return;
            context.report({
                node: literal,
                message: `loose semantic literal ${JSON.stringify(literal.value)}: use the exported \`as const\` object`,
            });
        };
        return {
            Program(program) {
                constantRanges = exportedConstInitializers(program).map((initializer) => [
                    initializer.start,
                    initializer.end,
                ]);
            },
            TSTypeAliasDeclaration(node) {
                if (node.typeAnnotation.type !== "TSUnionType")
                    return;
                const literals = node.typeAnnotation.types.filter((member) => member.type === "TSLiteralType" &&
                    member.literal.type === "Literal" &&
                    typeof member.literal.value === "string");
                if (literals.length > 1) {
                    context.report({
                        node,
                        message: `literal union ${node.id.name}: derive the type from an exported \`as const\` object`,
                    });
                }
            },
            BinaryExpression(node) {
                if (!COMPARISON_OPERATORS.has(node.operator))
                    return;
                if (isTypeofOperand(node.left) || isTypeofOperand(node.right))
                    return;
                for (const side of [node.left, node.right]) {
                    if (side.type === "Literal" && typeof side.value === "string") {
                        reportLoose(side);
                    }
                }
            },
            TSLiteralType(node) {
                if (node.literal.type === "Literal" &&
                    typeof node.literal.value === "string" &&
                    !namesUtilityKey(node) &&
                    !namesElement(node)) {
                    reportLoose(node.literal);
                }
            },
        };
    },
});
