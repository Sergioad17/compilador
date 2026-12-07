"""Identify incompatible geometry calls on children of the same Tkinter container."""

import ast

from miezee.core.errors import SemanticError


def _tkinter_imports(body: list[ast.stmt]) -> tuple[set[str], set[str]]:
    modules: set[str] = set()
    constructors: set[str] = set()
    for statement in body:
        if isinstance(statement, ast.Import):
            for alias in statement.names:
                if alias.name in {"tkinter", "tkinter.ttk"}:
                    modules.add(alias.asname or alias.name.partition(".")[0])
        elif isinstance(statement, ast.ImportFrom) and statement.module in {"tkinter", "tkinter.ttk"}:
            for alias in statement.names:
                if alias.name == "ttk" and statement.module == "tkinter":
                    modules.add(alias.asname or alias.name)
                elif alias.name[0].isupper():
                    constructors.add(alias.asname or alias.name)
    return modules, constructors


def _widget_parent(node: ast.AST, modules: set[str], constructors: set[str]) -> str:
    if not isinstance(node, ast.Call):
        return ""
    name = ast.unparse(node.func)
    module, _, widget = name.rpartition(".")
    if name not in constructors and not (
        widget[:1].isupper() and (module in modules or module.removesuffix(".ttk") in modules)
    ):
        return ""
    parent = next((item.value for item in node.keywords if item.arg == "master"), None)
    if parent is None and node.args:
        parent = node.args[0]
    return ast.unparse(parent) if isinstance(parent, (ast.Name, ast.Attribute)) else ""


def _layout_errors(
    body: list[ast.stmt], modules: set[str], constructors: set[str]
) -> list[SemanticError]:
    errors: list[SemanticError] = []
    widgets: dict[str, str] = {}
    managers: dict[str, str] = {}
    for statement in body:
        if isinstance(statement, ast.Assign) and len(statement.targets) == 1:
            target = statement.targets[0]
            parent = _widget_parent(statement.value, modules, constructors)
            if parent and isinstance(target, (ast.Name, ast.Attribute)):
                name = ast.unparse(target)
                # A new widget assigned to the same variable has a new container identity.
                managers.pop(name, None)
                widgets = {child: owner for child, owner in widgets.items() if owner != name}
                widgets[name] = parent
                continue

        call = statement.value if isinstance(statement, ast.Expr) else None
        if (
            isinstance(call, ast.Call)
            and isinstance(call.func, ast.Attribute)
            and call.func.attr in {"pack", "grid"}
            and not call.args
            and all(keyword.arg not in {"in_", "in", "cnf", None} for keyword in call.keywords)
        ):
            widget = call.func.value
            parent = widgets.get(ast.unparse(widget)) or _widget_parent(widget, modules, constructors)
            if parent:
                manager = call.func.attr
                previous = managers.setdefault(parent, manager)
                if previous != manager:
                    errors.append(
                        SemanticError(
                            "PY-TK-LAYOUT",
                            call.lineno,
                            ast.unparse(call),
                            f"El contenedor '{parent}' ya usa {previous}() para sus widgets y este codigo usa "
                            f"{manager}() en el mismo contenedor. Usa el mismo gestor en ese contenedor "
                            "o crea un Frame separado.",
                            "PY11",
                            f"Coloca este widget con {previous}() o dentro de otro Frame.",
                            [parent],
                            column=call.col_offset + 1,
                        )
                    )
                continue

        # An intervening operation can rebind widgets, remove them or switch layouts.
        if not isinstance(statement, (ast.Import, ast.ImportFrom)):
            widgets.clear()
            managers.clear()
    return errors


def check_tkinter_layout(tree: ast.Module) -> list[SemanticError]:
    modules, constructors = _tkinter_imports(tree.body)
    errors = _layout_errors(tree.body, modules, constructors) if modules or constructors else []
    for node in ast.walk(tree):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        local_modules, local_constructors = _tkinter_imports(node.body)
        parameters = {arg.arg for arg in ast.iter_child_nodes(node.args) if isinstance(arg, ast.arg)}
        scope_modules = (modules - parameters) | local_modules
        scope_constructors = (constructors - parameters) | local_constructors
        if scope_modules or scope_constructors:
            errors.extend(_layout_errors(node.body, scope_modules, scope_constructors))
    return errors
