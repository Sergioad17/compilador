"""Detect an out-of-range index in rows from a simple SQLite SELECT."""

import ast
import re

from miezee.core.errors import SemanticError


_IDENTIFIER = r"[A-Za-z_][A-Za-z_0-9]*"
_COLUMN = rf"(?:{_IDENTIFIER}\.)?{_IDENTIFIER}"
_SIMPLE_SELECT = re.compile(
    rf"\s*SELECT\s+({_COLUMN}(?:\s*,\s*{_COLUMN})*)\s+FROM\s+{_COLUMN}\b",
    re.IGNORECASE,
)


def check_sqlite_rows(tree: ast.AST) -> list[SemanticError]:
    if not isinstance(tree, ast.Module):
        return []
    if any(isinstance(node, ast.Attribute) and node.attr == "row_factory" for node in ast.walk(tree)):
        return []
    connectors = {
        f"{alias.asname or alias.name}.connect"
        for node in tree.body
        if isinstance(node, ast.Import)
        for alias in node.names
        if alias.name == "sqlite3"
    }
    connectors.update(
        alias.asname or alias.name
        for node in tree.body
        if isinstance(node, ast.ImportFrom) and node.module == "sqlite3" and node.level == 0
        for alias in node.names if alias.name == "connect"
    )
    if not connectors:
        return []

    errors = _row_errors(tree.body, connectors, instance=False)
    for statement in tree.body:
        if isinstance(statement, ast.ClassDef):
            # Resolve instance attributes within their own class.
            errors.extend(_row_errors(list(ast.walk(statement)), connectors, instance=True))
    return errors


def _row_errors(nodes: list[ast.AST], connectors: set[str], *, instance: bool) -> list[SemanticError]:
    assignments: dict[str, list[ast.expr]] = {}
    for node in nodes:
        if not isinstance(node, ast.Assign):
            continue
        for target in node.targets:
            if (not instance and isinstance(target, ast.Name)) or (
                instance and isinstance(target, ast.Attribute)
                and isinstance(target.value, ast.Name)
                and target.value.id == "self"
            ):
                assignments.setdefault(ast.unparse(target), []).append(node.value)

    connections = {
        target for target, values in assignments.items()
        if len(values) == 1 and isinstance(values[0], ast.Call)
        and ast.unparse(values[0].func) in connectors
    }
    cursors = {
        target for target, values in assignments.items()
        if len(values) == 1 and isinstance(values[0], ast.Call)
        and isinstance(values[0].func, ast.Attribute) and values[0].func.attr == "cursor"
        and ast.unparse(values[0].func.value) in connections
    }

    sqlite_executors = cursors | connections
    candidates = nodes if instance else (
        node for statement in nodes if isinstance(statement, (ast.Assign, ast.Expr))
        for node in ast.walk(statement)
    )
    errors: list[SemanticError] = []
    for node in candidates:
        if isinstance(node, (ast.ListComp, ast.SetComp, ast.GeneratorExp)) and len(node.generators) == 1:
            generator = node.generators[0]
            row, index = generator.target, node.elt
            call = generator.iter
            if not isinstance(row, ast.Name) or not isinstance(index, ast.Subscript):
                continue
            if not isinstance(index.value, ast.Name) or index.value.id != row.id:
                continue
            if not isinstance(index.slice, ast.Constant) or type(index.slice.value) is not int:
                continue
            if not isinstance(call, ast.Call) or not isinstance(call.func, ast.Attribute):
                continue
            if call.func.attr != "execute" or ast.unparse(call.func.value) not in sqlite_executors:
                continue
            if not call.args or not isinstance(call.args[0], ast.Constant) or not isinstance(call.args[0].value, str):
                continue
            projection = _SIMPLE_SELECT.match(call.args[0].value)
            if not projection:
                continue
            width = len(projection.group(1).split(","))
            if index.slice.value >= width:
                instruction = ast.unparse(index)
                errors.append(SemanticError(
                    "PY-SQLITE-COLUMNA", index.lineno, instruction,
                    f"La consulta SQLite devuelve {width} columna(s), pero '{instruction}' intenta leer el indice {index.slice.value}.",
                    "PY12", "Usa el indice correcto a partir de cero o incluye la columna requerida en SELECT.",
                    column=index.col_offset + 1,
                ))
    return errors
