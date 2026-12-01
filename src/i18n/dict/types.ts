// Every translation file must contain exactly the keys of the English source.
// Missing or extra keys in French or Arabic are compile-time errors.
export type Dict<T extends Record<string, string>> = { [K in keyof T]: string };
