"""Independent Python reference and explicit headless adapter for board-definition-v1.

``triangular_game.create_topology_match`` exposes the opt-in headless adapter;
it does not turn the legacy Pygame coordinate engine into a surface engine.
The JavaScript implementation remains the product authority, while this module
independently mirrors bounded ``simple-rays-v1`` transport for fixed-contract
verification.  It deliberately does not claim full attack/cut parity.
"""

from __future__ import annotations

from collections import defaultdict, deque
from dataclasses import dataclass
from decimal import Decimal
from hashlib import sha256
import json
import math
import re
from types import MappingProxyType
from typing import Any, Iterable, Mapping


SCHEMA_VERSION = 1
COORDINATE_SYSTEM = "triangular-axial-v1"
BOARD_HASH_SCHEMA_VERSION = "board-hash-v1"
DEFAULT_LIMITS = MappingProxyType(
    {
        "vertices": 1024,
        "faces": 2048,
        "edge_occurrences": 4096,
        "seam_pairs": 512,
        "starting_vertices": 6,
        "json_bytes": 1024 * 1024,
        "coordinate_abs": 32768,
    }
)
_DIRECTIONS = frozenset({(1, 0), (-1, 0), (0, 1), (0, -1), (1, -1), (-1, 1)})
_STABLE_IDENTIFIER = re.compile(r"[A-Za-z0-9][A-Za-z0-9:,_-]{0,127}\Z")


def _error(code: str, location: str, detail: str) -> dict[str, str]:
    return {"code": code, "location": location, "detail": detail}


def _edge_key(left: str, right: str) -> tuple[str, str]:
    return (left, right) if left < right else (right, left)


def _occurrence_id(face_id: str, side_index: int) -> str:
    return f"{face_id}:{side_index}"


def _is_integer(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _is_stable_identifier(value: Any) -> bool:
    """Match the ASCII-only identifier contract used by the Web compiler.

    The board hash sorts identifiers.  Restricting gameplay identifiers and
    generator object keys to this portable ASCII token grammar prevents Python
    and JavaScript locale collation from assigning different canonical orders.
    """

    return isinstance(value, str) and bool(_STABLE_IDENTIFIER.fullmatch(value))


def _validate_generator_keys(value: Any, errors: list[dict[str, str]], location: str = "generator") -> None:
    """Reject generator metadata whose object keys cannot be canonically sorted."""

    if isinstance(value, Mapping):
        for key, child in value.items():
            key_location = f"{location}.{key}"
            if not _is_stable_identifier(key):
                errors.append(_error("INVALID_GENERATOR_KEY", location, "generator object keys must be stable ASCII identifiers"))
                continue
            _validate_generator_keys(child, errors, key_location)
    elif isinstance(value, list):
        for index, child in enumerate(value):
            _validate_generator_keys(child, errors, f"{location}[{index}]")


def _js_number(value: float) -> str:
    """Render a finite float using JSON.stringify's observable thresholds.

    The definition's fixed fields are integers, but ``generator`` deliberately
    accepts ordinary JSON metadata.  Its numeric spelling participates in the
    board hash, so Python's default exponent formatting is not sufficient.
    """

    if not math.isfinite(value):
        return "null"
    if value == 0:
        return "0"
    absolute = abs(value)
    if 1e-6 <= absolute < 1e21:
        rendered = format(Decimal(repr(value)), "f")
        if "." in rendered:
            rendered = rendered.rstrip("0").rstrip(".")
        return rendered
    rendered = repr(value).lower()
    if "e" not in rendered:
        rendered = format(value, ".15e")
    mantissa, exponent = rendered.split("e")
    mantissa = mantissa.rstrip("0").rstrip(".")
    exponent_value = int(exponent)
    return mantissa + ("e+" if exponent_value >= 0 else "e-") + str(abs(exponent_value))


def _stable_json(value: Any) -> str:
    """Return the same recursive sorted JSON text as JS stableStringify."""

    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    if _is_integer(value):
        return str(value)
    if isinstance(value, float):
        return _js_number(value)
    if isinstance(value, list):
        return "[" + ",".join(_stable_json(item) for item in value) + "]"
    if isinstance(value, Mapping):
        if not all(isinstance(key, str) for key in value):
            raise TypeError("JSON object keys must be strings")
        return "{" + ",".join(
            json.dumps(key, ensure_ascii=False, separators=(",", ":")) + ":" + _stable_json(value[key])
            for key in sorted(value)
        ) + "}"
    raise TypeError("Unsupported JSON value")


def _copy_json(value: Any) -> Any:
    """Copy after applying JavaScript JSON serialization semantics."""

    return json.loads(_stable_json(value))


def _normalize_topology(topology: Mapping[str, Any]) -> dict[str, Any]:
    """Mirror BoardDefinition.js normalizeTopology exactly for JSON input."""

    normalized = {
        "family": topology.get("family"),
        "movementStrategy": topology.get("movementStrategy", "simple-rays-v1"),
        "territoryStrategy": topology.get("territoryStrategy", "surface-discrete-v1"),
        "specialVertexPolicy": topology.get("specialVertexPolicy", "stop"),
    }
    if isinstance(topology.get("preset"), str):
        normalized["preset"] = topology["preset"]
    return normalized


class BoardValidationError(ValueError):
    """Raised by compile/canonical operations after structured validation fails."""

    def __init__(self, errors: Iterable[Mapping[str, str]]):
        self.errors = tuple(dict(item) for item in errors)
        codes = ", ".join(item["code"] for item in self.errors)
        super().__init__(f"Invalid board definition: {codes}")


class TopologyPositionError(ValueError):
    """Raised when a scoring position is not a valid canonical sample state."""


class _UnionFind:
    def __init__(self, items: Iterable[str]):
        self.parent = {item: item for item in items}
        self.rank = {item: 0 for item in self.parent}

    def find(self, item: str) -> str:
        root = self.parent[item]
        while root != self.parent[root]:
            root = self.parent[root]
        while item != root:
            parent = self.parent[item]
            self.parent[item] = root
            item = parent
        return root

    def union(self, left: str, right: str) -> None:
        left_root = self.find(left)
        right_root = self.find(right)
        if left_root == right_root:
            return
        if self.rank[left_root] < self.rank[right_root]:
            left_root, right_root = right_root, left_root
        self.parent[right_root] = left_root
        if self.rank[left_root] == self.rank[right_root]:
            self.rank[left_root] += 1


@dataclass(frozen=True)
class EdgeOccurrence:
    id: str
    face_id: str
    side_index: int
    vertices: tuple[str, str]


@dataclass(frozen=True)
class CompiledBoard:
    """Compiled, immutable-by-convention board input for rules and scoring."""

    definition: Mapping[str, Any]
    board_hash: str
    canonical_vertices: tuple[str, ...]
    vertex_to_canonical: Mapping[str, str]
    canonical_members: Mapping[str, tuple[str, ...]]
    adjacency: Mapping[str, frozenset[str]]
    real_boundary_vertex_ids: frozenset[str]
    real_boundary_edge_ids: tuple[str, ...]
    sample_ids: tuple[str, ...]
    sample_adjacency: Mapping[str, frozenset[str]]
    sample_weights: Mapping[str, int]
    boundary_components: int
    euler_characteristic: int
    orientable: bool
    special_vertex_ids: frozenset[str]
    vertex_links: tuple[Mapping[str, Any], ...]
    starting_roots: Mapping[str, tuple[str, ...]]
    occurrences: Mapping[str, EdgeOccurrence]
    occurrence_to_edge: Mapping[str, str]


def _merged_limits(limits: Mapping[str, int] | None) -> dict[str, int]:
    result = dict(DEFAULT_LIMITS)
    if limits:
        for key, value in limits.items():
            if key in result and _is_integer(value) and value > 0:
                result[key] = value
    return result


def _is_unit_lattice_triangle(coordinates: list[tuple[int, int]]) -> bool:
    if len(coordinates) != 3:
        return False
    edges = {
        (coordinates[(index + 1) % 3][0] - coordinates[index][0],
         coordinates[(index + 1) % 3][1] - coordinates[index][1])
        for index in range(3)
    }
    # Every side must be a one-step triangular-lattice edge.  Reversing a face
    # changes all three directions but remains valid.
    return all(edge in _DIRECTIONS for edge in edges)


def _face_double_area(coordinates: list[tuple[int, int]]) -> int:
    first, second, third = coordinates
    return (second[0] - first[0]) * (third[1] - first[1]) - (
        second[1] - first[1]
    ) * (third[0] - first[0])


def _disconnected_vertex_ids(vertex_ids: list[str], occurrences: Mapping[str, EdgeOccurrence]) -> list[str]:
    if not vertex_ids:
        return vertex_ids
    adjacency: dict[str, set[str]] = {vertex_id: set() for vertex_id in vertex_ids}
    for occurrence in occurrences.values():
        left, right = occurrence.vertices
        adjacency[left].add(right)
        adjacency[right].add(left)
    seen = {vertex_ids[0]}
    todo = [vertex_ids[0]]
    while todo:
        vertex_id = todo.pop()
        for neighbor in adjacency[vertex_id]:
            if neighbor not in seen:
                seen.add(neighbor)
                todo.append(neighbor)
    return [vertex_id for vertex_id in vertex_ids if vertex_id not in seen]


def validate_board_definition(raw: Any, limits: Mapping[str, int] | None = None) -> dict[str, Any]:
    """Validate plain board-definition-v1 JSON without compiling it."""

    active_limits = _merged_limits(limits)
    errors: list[dict[str, str]] = []
    if not isinstance(raw, Mapping):
        return {"ok": False, "errors": [_error("INVALID_DEFINITION", "root", "definition must be an object")]}
    try:
        encoded = json.dumps(raw, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    except (TypeError, ValueError):
        return {"ok": False, "errors": [_error("INVALID_DEFINITION", "root", "definition must be JSON serializable")]}
    if len(encoded) > active_limits["json_bytes"]:
        return {"ok": False, "errors": [_error("LIMIT_EXCEEDED", "root", "definition exceeds JSON byte limit")]}

    if raw.get("schemaVersion") != SCHEMA_VERSION:
        errors.append(_error("UNSUPPORTED_SCHEMA", "schemaVersion", "expected schemaVersion 1"))
    if raw.get("coordinateSystem") != COORDINATE_SYSTEM:
        errors.append(_error("INVALID_COORDINATE_SYSTEM", "coordinateSystem", "expected triangular-axial-v1"))

    topology = raw.get("topology")
    if not isinstance(topology, Mapping):
        errors.append(_error("INVALID_TOPOLOGY", "topology", "topology must be an object"))
    else:
        if topology.get("family") not in {"planar", "surface"}:
            errors.append(_error("INVALID_TOPOLOGY", "topology.family", "family must be planar or surface"))
        if topology.get("movementStrategy", "simple-rays-v1") not in {"simple-rays-v1", "simple-rays-v2", "simple-rays-v3"}:
            errors.append(_error("UNSUPPORTED_MOVEMENT_STRATEGY", "topology.movementStrategy", "expected simple-rays-v1, simple-rays-v2 or simple-rays-v3"))

    vertices = raw.get("vertices")
    vertex_coordinates: dict[str, tuple[int, int]] = {}
    coordinate_ids: dict[tuple[int, int], str] = {}
    if not isinstance(vertices, list) or not vertices:
        errors.append(_error("INVALID_VERTICES", "vertices", "vertices must be a non-empty list"))
        vertices = []
    elif len(vertices) > active_limits["vertices"]:
        errors.append(_error("LIMIT_EXCEEDED", "vertices", "vertex limit exceeded"))
    for index, vertex in enumerate(vertices):
        location = f"vertices[{index}]"
        if not isinstance(vertex, Mapping) or not _is_stable_identifier(vertex.get("id")):
            errors.append(_error("INVALID_VERTEX_ID", location + ".id", "vertex ID must be a stable ASCII identifier"))
            continue
        vertex_id = vertex["id"]
        if vertex_id in vertex_coordinates:
            errors.append(_error("DUPLICATE_VERTEX_ID", location + ".id", "vertex ID is repeated"))
            continue
        coordinate = vertex.get("coordinate")
        if (
            not isinstance(coordinate, list)
            or len(coordinate) != 2
            or not all(_is_integer(value) for value in coordinate)
            or any(abs(value) > active_limits["coordinate_abs"] for value in coordinate)
        ):
            errors.append(_error("INVALID_COORDINATE", location + ".coordinate", "coordinate must contain two bounded integers"))
            continue
        coordinate_tuple = (coordinate[0], coordinate[1])
        if coordinate_tuple in coordinate_ids:
            errors.append(_error("DUPLICATE_VERTEX_COORDINATE", location + ".coordinate", "coordinate is already used"))
            continue
        vertex_coordinates[vertex_id] = coordinate_tuple
        coordinate_ids[coordinate_tuple] = vertex_id

    faces = raw.get("faces")
    face_ids: set[str] = set()
    face_vertex_sets: set[tuple[str, str, str]] = set()
    edge_uses: dict[tuple[str, str], list[str]] = defaultdict(list)
    occurrences: dict[str, EdgeOccurrence] = {}
    valid_faces: list[Mapping[str, Any]] = []
    if not isinstance(faces, list) or not faces:
        errors.append(_error("INVALID_FACES", "faces", "faces must be a non-empty list"))
        faces = []
    elif len(faces) > active_limits["faces"]:
        errors.append(_error("LIMIT_EXCEEDED", "faces", "face limit exceeded"))
    for index, face in enumerate(faces):
        location = f"faces[{index}]"
        if not isinstance(face, Mapping) or not _is_stable_identifier(face.get("id")):
            errors.append(_error("INVALID_FACE_ID", location + ".id", "face ID must be a stable ASCII identifier"))
            continue
        face_id = face["id"]
        if face_id in face_ids:
            errors.append(_error("DUPLICATE_FACE_ID", location + ".id", "face ID is repeated"))
            continue
        face_ids.add(face_id)
        face_vertices = face.get("vertices")
        if not isinstance(face_vertices, list) or len(face_vertices) != 3:
            errors.append(_error("DEGENERATE_FACE", location + ".vertices", "a v1 face has exactly three vertices"))
            continue
        if len(set(face_vertices)) != 3:
            errors.append(_error("DEGENERATE_FACE", location + ".vertices", "a face cannot repeat a vertex"))
            continue
        unknown = [vertex_id for vertex_id in face_vertices if vertex_id not in vertex_coordinates]
        if unknown:
            errors.append(_error("UNKNOWN_FACE_VERTEX", location + ".vertices", "face references an unknown vertex"))
            continue
        coordinates = [vertex_coordinates[vertex_id] for vertex_id in face_vertices]
        if _face_double_area(coordinates) == 0:
            errors.append(_error("DEGENERATE_FACE", location + ".vertices", "face has zero area"))
            continue
        if not _is_unit_lattice_triangle(coordinates):
            errors.append(_error("NON_UNIT_TRIANGULAR_EDGE", location + ".vertices", "face edges must be unit triangular-lattice edges"))
            continue
        face_vertex_set = tuple(sorted(face_vertices))
        if face_vertex_set in face_vertex_sets:
            errors.append(_error("DUPLICATE_FACE", location + ".vertices", "|".join(face_vertex_set)))
            continue
        face_vertex_sets.add(face_vertex_set)
        valid_face = {"id": face_id, "vertices": list(face_vertices)}
        valid_faces.append(valid_face)
        for side_index in range(3):
            left = face_vertices[side_index]
            right = face_vertices[(side_index + 1) % 3]
            occurrence = EdgeOccurrence(
                id=_occurrence_id(face_id, side_index),
                face_id=face_id,
                side_index=side_index,
                vertices=(left, right),
            )
            occurrences[occurrence.id] = occurrence
            edge_uses[_edge_key(left, right)].append(face_id)
    if len(occurrences) > active_limits["edge_occurrences"]:
        errors.append(_error("LIMIT_EXCEEDED", "faces", "edge occurrence limit exceeded"))
    for edge, uses in edge_uses.items():
        if len(uses) > 2:
            errors.append(_error("NON_MANIFOLD_EDGE", "faces", f"edge {edge[0]}|{edge[1]} has {len(uses)} incident faces"))

    seam_pairs = raw.get("seamPairs", [])
    paired_occurrences: set[str] = set()
    pair_ids: set[str] = set()
    if not isinstance(seam_pairs, list):
        errors.append(_error("INVALID_SEAM_PAIRS", "seamPairs", "seamPairs must be a list"))
        seam_pairs = []
    elif len(seam_pairs) > active_limits["seam_pairs"]:
        errors.append(_error("LIMIT_EXCEEDED", "seamPairs", "seam pair limit exceeded"))
    for index, pair in enumerate(seam_pairs):
        location = f"seamPairs[{index}]"
        if not isinstance(pair, Mapping) or not _is_stable_identifier(pair.get("id")):
            errors.append(_error("INVALID_SEAM_ID", location + ".id", "seam pair ID must be a stable ASCII identifier"))
            continue
        if pair["id"] in pair_ids:
            errors.append(_error("DUPLICATE_SEAM_ID", location + ".id", "seam pair ID is repeated"))
        pair_ids.add(pair["id"])
        left_id = pair.get("edgeOccurrenceA")
        right_id = pair.get("edgeOccurrenceB")
        endpoint_map = pair.get("endpointMap")
        if left_id not in occurrences or right_id not in occurrences:
            errors.append(_error("UNKNOWN_EDGE_OCCURRENCE", location, "seam pair references an unknown occurrence"))
            continue
        if left_id == right_id:
            errors.append(_error("SELF_SEAM", location, "a boundary occurrence cannot be paired with itself"))
            continue
        valid_endpoint_map = (
            isinstance(endpoint_map, list)
            and len(endpoint_map) == 2
            and all(_is_integer(value) for value in endpoint_map)
            and endpoint_map in ([0, 1], [1, 0])
        )
        if not valid_endpoint_map:
            errors.append(_error("INVALID_ENDPOINT_MAP", location + ".endpointMap", "endpointMap must be [0, 1] or [1, 0]"))
        for occurrence_id in (left_id, right_id):
            occurrence = occurrences[occurrence_id]
            if len(edge_uses[_edge_key(*occurrence.vertices)]) != 1:
                errors.append(_error("SEAM_REQUIRES_BOUNDARY_EDGE", location, "only a real boundary occurrence can be paired"))
            if occurrence_id in paired_occurrences:
                errors.append(_error("DUPLICATE_SEAM_OCCURRENCE", location, "a boundary occurrence has more than one pair"))
            paired_occurrences.add(occurrence_id)

    starting_vertices: dict[str, Any] | None = None
    if raw.get("startingVertices") is not None:
        candidate_starts = raw.get("startingVertices")
        if not isinstance(candidate_starts, Mapping):
            errors.append(_error("INVALID_STARTING_VERTICES", "startingVertices", "startingVertices must be an object"))
        else:
            starting_vertices = {}
            if len(candidate_starts) > active_limits["starting_vertices"]:
                errors.append(_error("LIMIT_EXCEEDED", "startingVertices", "starting vertex limit exceeded"))
            used_starts: set[str] = set()
            for player, raw_value in candidate_starts.items():
                if not _is_stable_identifier(player):
                    errors.append(_error("INVALID_STARTING_PLAYER_ID", f"startingVertices.{player}", "invalid player ID")); continue
                values = raw_value if isinstance(raw_value, list) else [raw_value]
                if not values or len(values) > active_limits["starting_vertices"]:
                    errors.append(_error("INVALID_STARTING_VERTICES", f"startingVertices.{player}", "expected one to six starts")); continue
                valid = True
                for vertex_id in values:
                    if not isinstance(vertex_id, str) or vertex_id not in vertex_coordinates:
                        errors.append(_error("UNKNOWN_START_VERTEX", f"startingVertices.{player}", "unknown start")); valid = False
                    elif vertex_id in used_starts:
                        errors.append(_error("DUPLICATE_START_VERTEX", f"startingVertices.{player}", "repeated start")); valid = False
                    else:
                        used_starts.add(vertex_id)
                if valid:
                    starting_vertices[player] = list(values) if isinstance(raw_value, list) else values[0]

    scoring: dict[str, Any] = {"strategy": "canonical-vertices-v1"}
    if raw.get("scoring") is not None:
        candidate_scoring = raw.get("scoring")
        if (
            not isinstance(candidate_scoring, Mapping)
            or (
                candidate_scoring.get("strategy") is not None
                and candidate_scoring.get("strategy") != "canonical-vertices-v1"
            )
        ):
            errors.append(_error("INVALID_SCORING", "scoring", "expected canonical-vertices-v1"))
        else:
            scoring = {"strategy": candidate_scoring.get("strategy") or "canonical-vertices-v1"}
            if candidate_scoring.get("weights") is not None:
                raw_weights = candidate_scoring.get("weights")
                if not isinstance(raw_weights, Mapping):
                    errors.append(_error("INVALID_SAMPLE_WEIGHT", "scoring.weights", "weights must be an object"))
                else:
                    scoring["weights"] = {}
                    for vertex_id, weight in raw_weights.items():
                        if (
                            vertex_id not in vertex_coordinates
                            or not _is_integer(weight)
                            or weight <= 0
                        ):
                            errors.append(_error("INVALID_SAMPLE_WEIGHT", f"scoring.weights.{vertex_id}", str(weight)))
                        else:
                            scoring["weights"][vertex_id] = weight

    if raw.get("generator") is not None:
        if not isinstance(raw["generator"], Mapping):
            errors.append(_error("INVALID_GENERATOR", "generator", "generator must be an object when present"))
        else:
            _validate_generator_keys(raw["generator"], errors)

    if errors:
        return {"ok": False, "errors": errors}
    normalized = {
        "schemaVersion": SCHEMA_VERSION,
        "coordinateSystem": COORDINATE_SYSTEM,
        "topology": _normalize_topology(topology if isinstance(topology, Mapping) else {"family": "planar"}),
        "vertices": _copy_json([{"id": vertex_id, "coordinate": list(coordinate)}
                                for vertex_id, coordinate in vertex_coordinates.items()]),
        "faces": _copy_json(valid_faces),
        "seamPairs": _copy_json(seam_pairs),
        "scoring": _copy_json(scoring),
    }
    if starting_vertices is not None:
        normalized["startingVertices"] = _copy_json(starting_vertices)
    if isinstance(raw.get("generator"), Mapping):
        normalized["generator"] = json.loads(_stable_json(raw["generator"]))
    return {"ok": True, "value": normalized, "errors": []}


def validate_board_json(text: str, limits: Mapping[str, int] | None = None) -> dict[str, Any]:
    """Parse and validate a JSON document while preserving structured errors."""

    if not isinstance(text, str):
        return {"ok": False, "errors": [_error("INVALID_JSON", "root", "JSON input must be text")]}
    try:
        raw = json.loads(text)
    except json.JSONDecodeError as exc:
        return {"ok": False, "errors": [_error("INVALID_JSON", "root", exc.msg)]}
    return validate_board_definition(raw, limits)


def _canonical_definition(value: Mapping[str, Any]) -> dict[str, Any]:
    canonical = _copy_json(value)
    canonical["vertices"].sort(key=lambda item: item["id"])
    canonical["faces"].sort(key=lambda item: item["id"])
    canonical["seamPairs"].sort(key=lambda item: item["id"])
    if "startingVertices" in canonical:
        canonical["startingVertices"] = {
            key: sorted(canonical["startingVertices"][key]) if isinstance(canonical["startingVertices"][key], list) else canonical["startingVertices"][key] for key in sorted(canonical["startingVertices"])
        }
    return canonical


def canonical_json(definition: Mapping[str, Any]) -> str:
    """Return the fixed UTF-8 JSON source used for the board SHA-256."""

    checked = validate_board_definition(definition)
    if not checked["ok"]:
        raise BoardValidationError(checked["errors"])
    canonical = _canonical_definition(checked["value"])
    return _stable_json(canonical)


def canonicalize_board(definition: Mapping[str, Any]) -> dict[str, Any]:
    """Normalize list/map order and calculate the board-definition-v1 SHA-256."""

    text = canonical_json(definition)
    canonical = json.loads(text)
    hash_payload = {
        "hashSchemaVersion": BOARD_HASH_SCHEMA_VERSION,
        "definition": canonical,
    }
    hash_text = _stable_json(hash_payload)
    return {"definition": canonical, "boardHash": sha256(hash_text.encode("utf-8")).hexdigest()}


def _boundary_components(boundary_edges: list[tuple[str, str]]) -> int:
    if not boundary_edges:
        return 0
    adjacency: dict[str, set[str]] = defaultdict(set)
    for left, right in boundary_edges:
        adjacency[left].add(right)
        adjacency[right].add(left)
    components = 0
    seen: set[str] = set()
    for start in sorted(adjacency):
        if start in seen:
            continue
        components += 1
        todo = [start]
        while todo:
            current = todo.pop()
            if current in seen:
                continue
            seen.add(current)
            todo.extend(adjacency[current] - seen)
    return components


def _orientable(face_ids: Iterable[str], face_constraints: Mapping[str, list[tuple[str, int]]]) -> bool:
    orientation: dict[str, int] = {}
    for first_face in sorted(face_ids):
        if first_face in orientation:
            continue
        orientation[first_face] = 1
        todo = [first_face]
        while todo:
            face_id = todo.pop()
            for other_face, multiplier in face_constraints.get(face_id, []):
                expected = orientation[face_id] * multiplier
                previous = orientation.get(other_face)
                if previous is None:
                    orientation[other_face] = expected
                    todo.append(other_face)
                elif previous != expected:
                    return False
    return True


def _freeze_mapping(mapping: Mapping[str, Any]) -> Mapping[str, Any]:
    return MappingProxyType(dict(mapping))


def _corner_for_occurrence_vertex(occurrence: EdgeOccurrence, raw_vertex_id: str) -> tuple[str, int]:
    if occurrence.vertices[0] == raw_vertex_id:
        return (occurrence.face_id, occurrence.side_index)
    if occurrence.vertices[1] == raw_vertex_id:
        return (occurrence.face_id, (occurrence.side_index + 1) % 3)
    raise ValueError("vertex is not an endpoint of this occurrence")


def _analyze_compiled_vertex_links(faces, ordered_edges, occurrences, vertex_to_canonical, occurrence_to_edge):
    graphs = {canonical_id: {} for canonical_id in set(vertex_to_canonical.values())}
    for face in faces:
        vertices = face["vertices"]
        for corner, raw_id in enumerate(vertices):
            graph = graphs[vertex_to_canonical[raw_id]]
            previous = occurrence_to_edge[_occurrence_id(face["id"], (corner + 2) % 3)]
            following = occurrence_to_edge[_occurrence_id(face["id"], corner)]
            graph.setdefault(previous, []).append(following)
            graph.setdefault(following, []).append(previous)
    links = []
    for canonical_id in sorted(graphs, key=lambda value: int(value.split(":")[1])):
        graph = graphs[canonical_id]; nodes = list(graph)
        if not nodes:
            links.append({"id": canonical_id, "manifold": False, "kind": "empty"}); continue
        unseen = set(nodes); components = 0
        while unseen:
            components += 1; pending = [unseen.pop()]
            while pending:
                for neighbor in set(graph[pending.pop()]):
                    if neighbor in unseen:
                        unseen.remove(neighbor); pending.append(neighbor)
        degrees = [len(graph[node]) for node in nodes]
        ones = degrees.count(1); legal = all(degree in (1, 2) for degree in degrees)
        kind = ("disconnected" if components != 1 else "branched" if not legal else
                "cycle" if ones == 0 else "path" if ones == 2 else "branched")
        links.append({"id": canonical_id, "manifold": kind in ("cycle", "path"), "kind": kind,
                      "incidentEdgeClassCount": len(nodes), "components": components})
    return links


def compile_board(definition: Mapping[str, Any]) -> CompiledBoard:
    """Compile point/edge/face identity, seams and discrete scoring topology."""

    checked = validate_board_definition(definition)
    if not checked["ok"]:
        raise BoardValidationError(checked["errors"])
    canonical_info = canonicalize_board(checked["value"])
    raw = canonical_info["definition"]
    vertex_ids = [vertex["id"] for vertex in raw["vertices"]]
    vertex_union = _UnionFind(vertex_ids)
    occurrences: dict[str, EdgeOccurrence] = {}
    raw_edge_groups: dict[tuple[str, str], list[str]] = defaultdict(list)
    for face in raw["faces"]:
        for side_index in range(3):
            vertices = face["vertices"]
            occurrence = EdgeOccurrence(
                id=_occurrence_id(face["id"], side_index),
                face_id=face["id"],
                side_index=side_index,
                vertices=(vertices[side_index], vertices[(side_index + 1) % 3]),
            )
            occurrences[occurrence.id] = occurrence
            raw_edge_groups[_edge_key(*occurrence.vertices)].append(occurrence.id)

    occurrence_union = _UnionFind(occurrences)
    for occurrence_ids in raw_edge_groups.values():
        for occurrence_id in occurrence_ids[1:]:
            occurrence_union.union(occurrence_ids[0], occurrence_id)
    seam_pairs = {pair["id"]: pair for pair in raw["seamPairs"]}
    for pair in seam_pairs.values():
        left = occurrences[pair["edgeOccurrenceA"]]
        right = occurrences[pair["edgeOccurrenceB"]]
        endpoint_map = pair["endpointMap"]
        vertex_union.union(left.vertices[0], right.vertices[endpoint_map[0]])
        vertex_union.union(left.vertices[1], right.vertices[endpoint_map[1]])
        occurrence_union.union(left.id, right.id)

    root_members: dict[str, list[str]] = defaultdict(list)
    for vertex_id in vertex_ids:
        root_members[vertex_union.find(vertex_id)].append(vertex_id)
    ordered_members = sorted((tuple(sorted(members)) for members in root_members.values()), key=lambda members: members[0])
    root_to_canonical = {
        vertex_union.find(member_ids[0]): f"cv:{index}" for index, member_ids in enumerate(ordered_members)
    }
    vertex_to_canonical = {
        vertex_id: root_to_canonical[vertex_union.find(vertex_id)] for vertex_id in vertex_ids
    }
    canonical_members = {
        f"cv:{index}": member_ids for index, member_ids in enumerate(ordered_members)
    }
    # The Web compiler assigns canonical IDs by ordered member group and then
    # exposes them in that creation order.  A lexical sort would put ``cv:10``
    # before ``cv:2`` and subtly change public sample iteration even though the
    # ID assignment itself is unchanged.
    canonical_order = tuple(f"cv:{index}" for index in range(len(ordered_members)))

    edge_members: dict[str, list[str]] = defaultdict(list)
    for occurrence_id in occurrences:
        edge_members[occurrence_union.find(occurrence_id)].append(occurrence_id)
    ordered_edges = sorted(
        (tuple(sorted(member_ids)) for member_ids in edge_members.values()),
        key=lambda member_ids: member_ids[0],
    )
    occurrence_to_edge: dict[str, str] = {}
    for index, member_ids in enumerate(ordered_edges):
        edge_id = f"ce:{index}"
        for occurrence_id in member_ids:
            occurrence_to_edge[occurrence_id] = edge_id

    vertex_links = _analyze_compiled_vertex_links(
        raw["faces"], ordered_edges, occurrences, vertex_to_canonical, occurrence_to_edge
    )
    special_vertices = {link["id"] for link in vertex_links if not link["manifold"] or link["kind"] != "cycle" or link["incidentEdgeClassCount"] != 6}
    adjacency: dict[str, set[str]] = {canonical_id: set() for canonical_id in canonical_members}
    boundary_edges: list[tuple[str, str]] = []
    face_constraints: dict[str, list[tuple[str, int]]] = defaultdict(list)
    for member_ids in ordered_edges:
        first = occurrences[member_ids[0]]
        left = vertex_to_canonical[first.vertices[0]]
        right = vertex_to_canonical[first.vertices[1]]
        if left == right:
            raise BoardValidationError(
                [_error("DEGENERATE_QUOTIENT_EDGE", member_ids[0], "edge endpoints collapse after gluing")]
            )
        adjacency[left].add(right)
        adjacency[right].add(left)
        if len(member_ids) == 1:
            boundary_edges.append((left, right))
            continue
        if len(member_ids) != 2:
            raise BoardValidationError(
                [_error("NON_MANIFOLD_EDGE", member_ids[0], "more than two edge occurrences share one compiled edge")]
            )
        second = occurrences[member_ids[1]]
        same_direction = (
            vertex_to_canonical[first.vertices[0]] == vertex_to_canonical[second.vertices[0]]
            and vertex_to_canonical[first.vertices[1]] == vertex_to_canonical[second.vertices[1]]
        )
        multiplier = -1 if same_direction else 1
        face_constraints[first.face_id].append((second.face_id, multiplier))
        face_constraints[second.face_id].append((first.face_id, multiplier))

    real_boundary_vertex_ids = frozenset(vertex for edge in boundary_edges for vertex in edge)
    boundary_components = _boundary_components(boundary_edges)
    euler_characteristic = len(canonical_members) - len(ordered_edges) + len(raw["faces"])
    orientable = _orientable((face["id"] for face in raw["faces"]), face_constraints)

    starts: dict[str, tuple[str, ...]] = {}
    occupied: set[str] = set()
    for player, raw_value in (raw.get("startingVertices") or {}).items():
        values = raw_value if isinstance(raw_value, list) else [raw_value]
        roots = tuple(vertex_to_canonical[vertex_id] for vertex_id in values)
        for root in roots:
            if root in occupied:
                raise BoardValidationError([_error("DUPLICATE_START_VERTEX", f"startingVertices.{player}", "starts merge after seam compilation")])
            occupied.add(root)
        starts[player] = roots

    raw_weights = raw.get("scoring", {}).get("weights", {})
    weights = {}
    for canonical_id, members in canonical_members.items():
        values = {raw_weights.get(member, 1) for member in members}
        if len(values) != 1:
            raise BoardValidationError([_error("CONFLICTING_CANONICAL_WEIGHT", "scoring.weights." + canonical_id, "merged weights differ")])
        weights[canonical_id] = next(iter(values))

    return CompiledBoard(
        definition=_freeze_mapping(raw),
        board_hash=canonical_info["boardHash"],
        canonical_vertices=canonical_order,
        vertex_to_canonical=_freeze_mapping(vertex_to_canonical),
        canonical_members=_freeze_mapping(canonical_members),
        adjacency=_freeze_mapping({key: frozenset(value) for key, value in adjacency.items()}),
        real_boundary_vertex_ids=real_boundary_vertex_ids,
        real_boundary_edge_ids=tuple(f"ce:{index}" for index, members in enumerate(ordered_edges) if len(members) == 1),
        sample_ids=canonical_order,
        sample_adjacency=_freeze_mapping({key: frozenset(value) for key, value in adjacency.items()}),
        sample_weights=_freeze_mapping(weights),
        boundary_components=boundary_components,
        euler_characteristic=euler_characteristic,
        orientable=orientable,
        special_vertex_ids=frozenset(special_vertices),
        vertex_links=tuple(vertex_links),
        starting_roots=_freeze_mapping(starts),
        occurrences=_freeze_mapping(occurrences),
        occurrence_to_edge=_freeze_mapping(occurrence_to_edge),
    )


def trace_straight_segment(
    board: CompiledBoard,
    start_vertex_id: str,
    end_vertex_id: str,
) -> dict[str, Any]:
    """Trace one planar axial segment without skipping an absent lattice point.

    This intentionally covers only the P1 planar regression.  Seam-aware rays
    remain a product-engine concern and are not inferred by this reference.
    """

    if not isinstance(board, CompiledBoard):
        raise TypeError("board must be a CompiledBoard")
    coordinates = {
        vertex["id"]: tuple(vertex["coordinate"]) for vertex in board.definition["vertices"]
    }
    if start_vertex_id not in coordinates or end_vertex_id not in coordinates:
        return {"ok": False, "vertices": (), "stopReason": "UNKNOWN_VERTEX"}
    start = coordinates[start_vertex_id]
    end = coordinates[end_vertex_id]
    dx = end[0] - start[0]
    dy = end[1] - start[1]
    if dx == 0 and dy != 0:
        step = (0, 1 if dy > 0 else -1)
    elif dy == 0 and dx != 0:
        step = (1 if dx > 0 else -1, 0)
    elif dx + dy == 0 and dx != 0:
        step = (1 if dx > 0 else -1, -1 if dx > 0 else 1)
    elif start == end:
        return {
            "ok": True,
            "vertices": (board.vertex_to_canonical[start_vertex_id],),
            "stopReason": "ENDPOINT",
        }
    else:
        return {"ok": False, "vertices": (), "stopReason": "NOT_COLLINEAR"}
    coordinate_to_vertex = {coordinate: vertex_id for vertex_id, coordinate in coordinates.items()}
    current = start
    vertices: list[str] = []
    while True:
        raw_vertex_id = coordinate_to_vertex.get(current)
        if raw_vertex_id is None:
            return {"ok": False, "vertices": tuple(vertices), "stopReason": "OUTSIDE_BOARD"}
        vertices.append(board.vertex_to_canonical[raw_vertex_id])
        if current == end:
            return {"ok": True, "vertices": tuple(vertices), "stopReason": "ENDPOINT"}
        current = (current[0] + step[0], current[1] + step[1])


def _position_owners(position: Mapping[str, Any], player_id: str) -> tuple[set[str], set[str]]:
    owners = position.get("owners")
    if owners is None:
        nodes = position.get("nodeSampleIds", {})
        lines = position.get("lineSampleIds", {})
        if not isinstance(nodes, Mapping) or not isinstance(lines, Mapping):
            raise TopologyPositionError("position requires owners or nodeSampleIds/lineSampleIds mappings")
        owners = {
            player: set(nodes.get(player, ())) | set(lines.get(player, ()))
            for player in set(nodes) | set(lines)
        }
    if not isinstance(owners, Mapping):
        raise TopologyPositionError("owners must be a mapping from player to sample IDs")
    owned = set(owners.get(player_id, ()))
    enemies: set[str] = set()
    for other_player, sample_ids in owners.items():
        if other_player != player_id:
            enemies.update(sample_ids)
    if owned & enemies:
        raise TopologyPositionError("POSITION_OVERLAP")
    return owned, enemies


def compute_territory(
    board: CompiledBoard,
    position: Mapping[str, Any],
    player_id: str,
) -> dict[str, Any]:
    """Compute F_i plus enemy-free, real-boundary-free sample components."""

    if not isinstance(board, CompiledBoard):
        raise TypeError("board must be a CompiledBoard")
    if not isinstance(position, Mapping):
        raise TopologyPositionError("position must be a mapping")
    owned, enemies = _position_owners(position, player_id)
    samples = set(board.sample_ids)
    if not owned <= samples or not enemies <= samples:
        raise TopologyPositionError("position refers to an unknown sample ID")
    remaining = samples - owned
    seen: set[str] = set()
    components: list[dict[str, Any]] = []
    enclosed: set[str] = set()
    for start in sorted(remaining):
        if start in seen:
            continue
        component: set[str] = set()
        todo: deque[str] = deque([start])
        while todo:
            sample_id = todo.popleft()
            if sample_id in seen:
                continue
            seen.add(sample_id)
            component.add(sample_id)
            todo.extend(neighbor for neighbor in board.sample_adjacency[sample_id] if neighbor in remaining and neighbor not in seen)
        touches_boundary = bool(component & board.real_boundary_vertex_ids)
        contains_enemy = bool(component & enemies)
        counted = not touches_boundary and not contains_enemy
        weight = sum(board.sample_weights[sample_id] for sample_id in component)
        ordered_ids = tuple(sorted(component))
        components.append(
            {
                "sampleIds": ordered_ids,
                "weight": weight,
                "touchesRealBoundary": touches_boundary,
                "containsEnemy": contains_enemy,
                "counted": counted,
            }
        )
        if counted:
            enclosed.update(component)
    owned_weight = sum(board.sample_weights[sample_id] for sample_id in owned)
    enclosed_weight = sum(board.sample_weights[sample_id] for sample_id in enclosed)
    return {
        "area": owned_weight + enclosed_weight,
        "ownedSampleIds": tuple(sorted(owned)),
        "enclosedSampleIds": tuple(sorted(enclosed)),
        "components": tuple(components),
    }


TOPOLOGY_MATCH_STATE_FORMAT = "topology-match-v1"
TOPOLOGY_MATCH_STATE_VERSION = 1

_PATH_FIELDS = frozenset({
    "pathId", "owner", "startVertexId", "endVertexId", "vertices",
    "edgeOccurrences", "seamCrossings", "directionState",
})
_PARTIAL_PATH_REQUIRED_FIELDS = frozenset({
    "pathId", "vertices", "edgeOccurrences", "seamCrossings", "directionState",
})
_SEAM_CROSSING_FIELDS = frozenset({
    "fromEdgeOccurrenceId", "toEdgeOccurrenceId", "sourceVertexId", "targetVertexId",
    "sourceEndpointIndex", "targetEndpointIndex", "sourceDirectionState", "targetDirectionState",
})
_ORDERED_TRIANGULAR_DIRECTIONS = (
    (1, 0), (0, 1), (-1, 1), (-1, 0), (0, -1), (1, -1),
)


def _raw_direction_index(board: CompiledBoard, from_vertex_id: str, to_vertex_id: str) -> int:
    """Return the Web triangular direction index for two raw vertices."""

    coordinates = {
        vertex["id"]: tuple(vertex["coordinate"])
        for vertex in board.definition["vertices"]
    }
    source = coordinates.get(from_vertex_id)
    destination = coordinates.get(to_vertex_id)
    if source is None or destination is None:
        return -1
    delta = (destination[0] - source[0], destination[1] - source[1])
    try:
        return _ORDERED_TRIANGULAR_DIRECTIONS.index(delta)
    except ValueError:
        return -1


def _seam_maps(board: CompiledBoard) -> dict[tuple[str, str], tuple[int, int]]:
    """Map each directed seam occurrence pair to its endpoint correspondence."""

    result: dict[tuple[str, str], tuple[int, int]] = {}
    for pair in board.definition.get("seamPairs", ()):  # validated before compilation
        left = pair["edgeOccurrenceA"]
        right = pair["edgeOccurrenceB"]
        endpoint_map = tuple(pair["endpointMap"])
        inverse = [0, 0]
        for source_index, target_index in enumerate(endpoint_map):
            inverse[target_index] = source_index
        result[(left, right)] = endpoint_map
        result[(right, left)] = tuple(inverse)
    return result


def _normalize_path_direction_state(value: Any) -> int:
    """Accept the serialized simple-rays-v1 direction domain only."""

    if not _is_integer(value) or value < 0 or value >= len(_ORDERED_TRIANGULAR_DIRECTIONS):
        _match_fail("INVALID_DIRECTION_STATE")
    return value


def _normalize_seam_crossings(board: CompiledBoard, value: Any) -> list[dict[str, Any]]:
    if not isinstance(value, list):
        _match_fail("INVALID_SEAM_CROSSINGS")
    directed_maps = _seam_maps(board)
    normalized: list[dict[str, Any]] = []
    for index, crossing in enumerate(value):
        label = f"seamCrossings[{index}]"
        if not isinstance(crossing, Mapping) or set(crossing) != _SEAM_CROSSING_FIELDS:
            _match_fail("INVALID_SEAM_CROSSING", label)
        from_occurrence = crossing["fromEdgeOccurrenceId"]
        to_occurrence = crossing["toEdgeOccurrenceId"]
        endpoint_map = directed_maps.get((from_occurrence, to_occurrence))
        if endpoint_map is None:
            _match_fail("INVALID_SEAM_CROSSING", label)
        source_index = crossing["sourceEndpointIndex"]
        target_index = crossing["targetEndpointIndex"]
        if (not _is_integer(source_index) or source_index not in (0, 1)
                or not _is_integer(target_index) or target_index not in (0, 1)
                or not _is_integer(crossing["sourceDirectionState"])
                or not _is_integer(crossing["targetDirectionState"])
                or endpoint_map[source_index] != target_index):
            _match_fail("INVALID_SEAM_CROSSING", label)
        source_occurrence = board.occurrences.get(from_occurrence)
        target_occurrence = board.occurrences.get(to_occurrence)
        if source_occurrence is None or target_occurrence is None:
            _match_fail("UNKNOWN_EDGE_OCCURRENCE", label)
        if (crossing["sourceVertexId"] != source_occurrence.vertices[source_index]
                or crossing["targetVertexId"] != target_occurrence.vertices[target_index]):
            _match_fail("INVALID_SEAM_CROSSING", label)
        source_face = next(face for face in board.definition["faces"] if face["id"] == source_occurrence.face_id)
        target_face = next(face for face in board.definition["faces"] if face["id"] == target_occurrence.face_id)
        source_interior = source_face["vertices"][(source_occurrence.side_index + 2) % 3]
        target_interior = target_face["vertices"][(target_occurrence.side_index + 2) % 3]
        source_interior_direction = _raw_direction_index(board, crossing["sourceVertexId"], source_interior)
        expected_target_entry = _raw_direction_index(board, crossing["targetVertexId"], target_interior)
        if source_interior_direction < 0 or expected_target_entry < 0:
            _match_fail("INVALID_SEAM_CROSSING", label)
        expected_source_exit = (source_interior_direction + 3) % 6
        if (crossing["sourceDirectionState"] != expected_source_exit
                or crossing["targetDirectionState"] != expected_target_entry):
            _match_fail("INVALID_SEAM_CROSSING", label)
        normalized.append(_copy_json(crossing))
    return normalized


def _seam_bridges_vertices(
    board: CompiledBoard,
    crossings: Iterable[Mapping[str, Any]],
    source: str,
    destination: str,
) -> bool:
    """Conservatively allow a quoted seam transit between two path samples.

    This checks only that the serialized crossings can carry the source to a
    copy adjacent to the destination.  It deliberately does not claim to
    reimplement the Web ray tracer's full atlas-copy/direction state machine.
    """

    reachable = {source}
    pending = list(crossings)
    advanced = True
    while advanced:
        advanced = False
        for crossing in pending:
            source_canonical = board.vertex_to_canonical[crossing["sourceVertexId"]]
            target_canonical = board.vertex_to_canonical[crossing["targetVertexId"]]
            if source_canonical in reachable and target_canonical not in reachable:
                reachable.add(target_canonical)
                advanced = True
    return any(destination == candidate or destination in board.adjacency[candidate]
               for candidate in reachable)


def _normalize_logic_path(
    board: CompiledBoard,
    raw_path: Mapping[str, Any],
    expected_owner: str,
    *,
    require_complete: bool,
) -> dict[str, Any]:
    """Validate the portable, structural subset of a Web logic-path payload."""

    if not isinstance(raw_path, Mapping):
        _match_fail("INVALID_LOGIC_PATH")
    keys = set(raw_path)
    if not _PARTIAL_PATH_REQUIRED_FIELDS <= keys or not keys <= _PATH_FIELDS:
        _match_fail("INVALID_LOGIC_PATH")
    if require_complete and keys != _PATH_FIELDS:
        _match_fail("INVALID_LOGIC_PATH")
    path_id = raw_path.get("pathId")
    if not _is_stable_identifier(path_id):
        _match_fail("INVALID_LOGIC_PATH", str(path_id))
    if "owner" in raw_path and raw_path["owner"] != expected_owner:
        _match_fail("INVALID_LOGIC_PATH", str(path_id))
    vertices = raw_path.get("vertices")
    sample_ids = set(board.sample_ids)
    if (not isinstance(vertices, list) or len(vertices) < 2
            or any(not isinstance(vertex_id, str) or vertex_id not in sample_ids for vertex_id in vertices)):
        _match_fail("INVALID_LOGIC_PATH", str(path_id))
    start_vertex_id = raw_path.get("startVertexId", vertices[0])
    end_vertex_id = raw_path.get("endVertexId", vertices[-1])
    if start_vertex_id != vertices[0] or end_vertex_id != vertices[-1]:
        _match_fail("PATH_ENDPOINT_MISMATCH", str(path_id))
    direction_state = _normalize_path_direction_state(raw_path.get("directionState"))
    edge_occurrences = raw_path.get("edgeOccurrences")
    if (not isinstance(edge_occurrences, list)
            or any(not isinstance(occurrence_id, str) or occurrence_id not in board.occurrences
                   for occurrence_id in edge_occurrences)):
        _match_fail("UNKNOWN_EDGE_OCCURRENCE", str(path_id))
    seam_crossings = _normalize_seam_crossings(board, raw_path.get("seamCrossings"))
    for left, right in zip(vertices, vertices[1:]):
        if right in board.adjacency[left]:
            continue
        if not _seam_bridges_vertices(board, seam_crossings, left, right):
            _match_fail("PATH_DISCONTINUITY", str(path_id))
    normalized = {
        "pathId": path_id,
        "owner": expected_owner,
        "startVertexId": start_vertex_id,
        "endVertexId": end_vertex_id,
        "vertices": list(vertices),
        "edgeOccurrences": list(edge_occurrences),
        "seamCrossings": seam_crossings,
        "directionState": direction_state,
    }
    _assert_reproducible_path(board, normalized, expected_owner)
    return normalized


class TopologyMatchError(ValueError):
    """A fail-closed error from the Python topology state adapter."""

    def __init__(self, code: str, detail: str = ""):
        self.code = code
        self.detail = detail
        super().__init__(f"{code}: {detail}" if detail else code)


def _match_fail(code: str, detail: str = "") -> None:
    raise TopologyMatchError(code, detail)


class TopologyRayError(ValueError):
    """A bounded, transport-aware simple-rays-v1 reference error.

    The error codes deliberately match the small public error vocabulary used
    by the Web ``BoardPaths`` module.  Callers can therefore distinguish a bad
    position or direction selector from a normal ray stop result.
    """

    def __init__(self, code: str, detail: str = ""):
        self.code = code
        self.detail = detail
        super().__init__(f"{code}: {detail}" if detail else code)


RAY_STOP_REASONS = frozenset({
    "REAL_BOUNDARY", "BLOCKED", "REPEATED_STATE", "SPECIAL_VERTEX",
    "BUDGET_EXCEEDED", "NO_CONTINUATION",
})


def _ray_fail(code: str, detail: str = "") -> None:
    raise TopologyRayError(code, detail)


def _normalize_ray_position(board: CompiledBoard, position: Mapping[str, Any]) -> tuple[dict[str, list[str]], dict[str, str]]:
    """Validate the public ``coverageByPlayer`` ray input like Web BoardPaths.

    It is intentionally separate from territory's ``owners`` shorthand.  Rays
    use complete node/line coverage, and duplicate or overlapping samples are
    rejected before tracing rather than silently assigned to one player.
    """

    if not isinstance(position, Mapping) or not isinstance(position.get("coverageByPlayer"), Mapping):
        _ray_fail("INVALID_POSITION", "Position requires a coverageByPlayer object.")
    sample_ids = set(board.sample_ids)
    normalized: dict[str, list[str]] = {}
    owner_by_vertex_id: dict[str, str] = {}
    for player_id, coverage in position["coverageByPlayer"].items():
        if not isinstance(player_id, str) or not isinstance(coverage, list):
            _ray_fail("INVALID_POSITION", "Each player coverage must be an array.")
        seen: set[str] = set()
        normalized[player_id] = []
        for vertex_id in coverage:
            if not isinstance(vertex_id, str) or vertex_id not in sample_ids:
                _ray_fail("UNKNOWN_POSITION_VERTEX", f"Unknown canonical vertex: {vertex_id}")
            if vertex_id in seen:
                _ray_fail("DUPLICATE_POSITION_COVERAGE", f"Duplicate coverage for {vertex_id}")
            seen.add(vertex_id)
            owner = owner_by_vertex_id.get(vertex_id)
            if owner is not None and owner != player_id:
                _ray_fail("POSITION_OVERLAP", f"Multiple players cover {vertex_id}")
            owner_by_vertex_id[vertex_id] = player_id
            normalized[player_id].append(vertex_id)
    return normalized, owner_by_vertex_id


def _normalize_ray_direction_state(value: Any) -> dict[str, Any]:
    if _is_integer(value):
        value = {"directionIndex": value}
    if not isinstance(value, Mapping):
        _ray_fail("INVALID_DIRECTION_STATE", "directionState must be 0..5 or an object with directionIndex.")
    direction_index = value.get("directionIndex")
    if not _is_integer(direction_index) or direction_index < 0 or direction_index >= len(_ORDERED_TRIANGULAR_DIRECTIONS):
        _ray_fail("INVALID_DIRECTION_STATE", "directionState must be 0..5 or an object with directionIndex.")
    atlas_vertex_id = value.get("atlasVertexId")
    if atlas_vertex_id is not None and not isinstance(atlas_vertex_id, str):
        _ray_fail("INVALID_DIRECTION_STATE", "atlasVertexId must be a source vertex id.")
    max_steps = value.get("maxSteps")
    if max_steps is not None and (not _is_integer(max_steps) or max_steps < 1):
        _ray_fail("INVALID_DIRECTION_STATE", "maxSteps must be a positive integer.")
    return {
        "directionIndex": direction_index,
        "atlasVertexId": atlas_vertex_id,
        "maxSteps": max_steps,
    }


def _ray_traversal_index(board: CompiledBoard) -> dict[str, Any]:
    """Build the finite atlas and seam-exit index used by ``trace_ray``.

    This derives transport directly from the frozen definition's oriented face
    occurrences and endpoint map.  It does not infer a shortcut from quotient
    adjacency, which would lose the local incoming direction at a seam.
    """

    raw_coordinates = {
        vertex["id"]: tuple(vertex["coordinate"])
        for vertex in board.definition["vertices"]
    }
    raw_vertex_by_coordinate = {coordinate: vertex_id for vertex_id, coordinate in raw_coordinates.items()}
    raw_adjacency: dict[str, set[str]] = {vertex_id: set() for vertex_id in raw_coordinates}
    raw_edge_occurrences: dict[tuple[str, str], list[str]] = defaultdict(list)
    for occurrence in board.occurrences.values():
        left, right = occurrence.vertices
        raw_adjacency[left].add(right)
        raw_adjacency[right].add(left)
        raw_edge_occurrences[_edge_key(left, right)].append(occurrence.id)
    for occurrence_ids in raw_edge_occurrences.values():
        occurrence_ids.sort()

    raw_copies_by_canonical: dict[str, list[str]] = defaultdict(list)
    for raw_vertex_id, canonical_vertex_id in board.vertex_to_canonical.items():
        raw_copies_by_canonical[canonical_vertex_id].append(raw_vertex_id)
    for raw_vertex_ids in raw_copies_by_canonical.values():
        raw_vertex_ids.sort()

    faces_by_id = {face["id"]: face for face in board.definition["faces"]}

    def face_side(occurrence: EdgeOccurrence) -> dict[str, Any]:
        face = faces_by_id[occurrence.face_id]
        interior_vertex_id = face["vertices"][(occurrence.side_index + 2) % 3]
        left, right = occurrence.vertices
        endpoint_interior_directions = [
            _raw_direction_index(board, left, interior_vertex_id),
            _raw_direction_index(board, right, interior_vertex_id),
        ]
        return {
            "orientedVertices": occurrence.vertices,
            "interiorVertexId": interior_vertex_id,
            "endpointInteriorDirections": endpoint_interior_directions,
            "endpointExitDirections": [
                (direction + 3) % len(_ORDERED_TRIANGULAR_DIRECTIONS)
                for direction in endpoint_interior_directions
            ],
        }

    def inverse_endpoint_map(endpoint_map: Iterable[int]) -> tuple[int, int]:
        inverse = [0, 0]
        for source_index, target_index in enumerate(endpoint_map):
            inverse[target_index] = source_index
        return tuple(inverse)

    seam_exits: dict[tuple[str, int], list[dict[str, Any]]] = defaultdict(list)

    def add_transition(source: EdgeOccurrence, target: EdgeOccurrence, endpoint_map: Iterable[int]) -> None:
        source_side = face_side(source)
        target_side = face_side(target)
        endpoint_values = tuple(endpoint_map)
        if board.definition["topology"]["movementStrategy"] == "simple-rays-v3":
            s0, s1 = (raw_coordinates[v] for v in source.vertices)
            t0, t1 = (raw_coordinates[target.vertices[i]] for i in endpoint_values)
            si = raw_coordinates[source_side["interiorVertexId"]]
            ti = raw_coordinates[target_side["interiorVertexId"]]

            def tangent(a: tuple[int, int], b: tuple[int, int]) -> int:
                return _ORDERED_TRIANGULAR_DIRECTIONS.index((b[0] - a[0], b[1] - a[1]))

            def side(a: tuple[int, int], b: tuple[int, int], p: tuple[int, int]) -> int:
                value = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
                return (value > 0) - (value < 0)

            s, t = tangent(s0, s1), tangent(t0, t1)
            orientation = -1 if side(s0, s1, si) == side(t0, t1, ti) else 1
        for source_index, target_index in enumerate(endpoint_values):
            source_raw_vertex_id = source.vertices[source_index]
            target_raw_vertex_id = target.vertices[target_index]
            source_exit_direction = source_side["endpointExitDirections"][source_index]
            target_entry_direction = target_side["endpointInteriorDirections"][target_index]
            if board.definition["topology"]["movementStrategy"] == "simple-rays-v3":
                target_entry_direction = (t + orientation * (source_exit_direction - s)) % 6
            seam_exits[(source_raw_vertex_id, source_exit_direction)].append({
                "fromEdgeOccurrenceId": source.id,
                "toEdgeOccurrenceId": target.id,
                "sourceRawVertexId": source_raw_vertex_id,
                "targetRawVertexId": target_raw_vertex_id,
                "sourceEndpointIndex": source_index,
                "targetEndpointIndex": target_index,
                "sourceDirectionState": source_exit_direction,
                "targetDirectionState": target_entry_direction,
            })

    for pair in board.definition.get("seamPairs", ()):  # definition already passed strict validation
        left = board.occurrences[pair["edgeOccurrenceA"]]
        right = board.occurrences[pair["edgeOccurrenceB"]]
        endpoint_map = tuple(pair["endpointMap"])
        add_transition(left, right, endpoint_map)
        add_transition(right, left, inverse_endpoint_map(endpoint_map))

    return {
        "rawCoordinates": raw_coordinates,
        "rawVertexByCoordinate": raw_vertex_by_coordinate,
        "rawAdjacency": raw_adjacency,
        "rawEdgeOccurrences": raw_edge_occurrences,
        "rawCopiesByCanonical": raw_copies_by_canonical,
        "seamExits": seam_exits,
        "realBoundary": set(board.real_boundary_vertex_ids),
        "specialVertices": set(board.special_vertex_ids),
        "stopOnEntry": {link["id"] for link in board.vertex_links
                        if not link["manifold"] or (link["kind"] == "cycle" and link["incidentEdgeClassCount"] != 6)},
    }


def _ray_regular_step(index: Mapping[str, Any], raw_vertex_id: str, direction_index: int) -> dict[str, Any] | None:
    coordinate = index["rawCoordinates"].get(raw_vertex_id)
    if coordinate is None:
        return None
    dx, dy = _ORDERED_TRIANGULAR_DIRECTIONS[direction_index]
    next_raw_vertex_id = index["rawVertexByCoordinate"].get((coordinate[0] + dx, coordinate[1] + dy))
    if next_raw_vertex_id is None or next_raw_vertex_id not in index["rawAdjacency"].get(raw_vertex_id, set()):
        return None
    return {
        "nextRawVertexId": next_raw_vertex_id,
        "occurrenceIds": list(index["rawEdgeOccurrences"].get(_edge_key(raw_vertex_id, next_raw_vertex_id), ())),
    }


def _ray_continuation(index: Mapping[str, Any], raw_vertex_id: str, direction_index: int) -> dict[str, Any]:
    direct = _ray_regular_step(index, raw_vertex_id, direction_index)
    if direct is not None:
        return {"kind": "regular", **direct}
    exits = index["seamExits"].get((raw_vertex_id, direction_index), ())
    if len(exits) == 1:
        return {"kind": "seam", **exits[0]}
    if len(exits) > 1:
        return {"kind": "ambiguous-seam"}
    return {"kind": "none"}


def _select_ray_initial_raw_copy(
    board: CompiledBoard,
    index: Mapping[str, Any],
    canonical_vertex_id: str,
    direction: Mapping[str, Any],
) -> str:
    selected = direction["atlasVertexId"]
    if selected is not None:
        if board.vertex_to_canonical.get(selected) != canonical_vertex_id:
            _ray_fail("INVALID_ATLAS_VERTEX", f"atlasVertexId is not a copy of {canonical_vertex_id}")
        return selected
    copies = index["rawCopiesByCanonical"].get(canonical_vertex_id, ())
    candidates = [
        raw_vertex_id for raw_vertex_id in copies
        if _ray_continuation(index, raw_vertex_id, direction["directionIndex"])["kind"] != "none"
    ]
    if len(candidates) == 1:
        return candidates[0]
    if not candidates and len(copies) == 1:
        return copies[0]
    if not candidates and len(copies) > 1:
        _ray_fail("AMBIGUOUS_ATLAS_COPY", f"No direction-selectable atlas copy exists for {canonical_vertex_id}")
    _ray_fail("AMBIGUOUS_ATLAS_COPY", f"Multiple atlas copies could continue; provide directionState.atlasVertexId.")


def _ray_result(
    vertices: list[str],
    edge_occurrences: list[str],
    seam_crossings: list[dict[str, Any]],
    stop_reason: str,
    steps: int,
    *,
    blocked_vertex_id: str | None = None,
    blocked_by_player_id: str | None = None,
) -> dict[str, Any]:
    result = {
        "vertices": list(vertices),
        "edgeOccurrences": list(edge_occurrences),
        "seamCrossings": _copy_json(seam_crossings),
        "stopReason": stop_reason,
        "steps": steps,
    }
    if blocked_vertex_id is not None:
        result["blockedVertexId"] = blocked_vertex_id
    if blocked_by_player_id is not None:
        result["blockedByPlayerId"] = blocked_by_player_id
    return result


def trace_ray(
    board: CompiledBoard,
    position: Mapping[str, Any],
    from_vertex_id: str,
    direction_state: int | Mapping[str, Any],
) -> dict[str, Any]:
    """Trace one finite, versioned ray from a canonical vertex.

    The reference follows the Web implementation state-for-state: a state is
    the quotient vertex, its selected atlas copy, and an oriented triangular
    direction.  It deliberately retains raw edge-occurrence and seam records
    so callers can independently verify a stored logical path rather than
    trusting only its two canonical endpoints.
    """

    if not isinstance(board, CompiledBoard):
        _ray_fail("INVALID_COMPILED_BOARD", "A compiled board-definition-v1 board is required.")
    _, owner_by_vertex_id = _normalize_ray_position(board, position)
    direction = _normalize_ray_direction_state(direction_state)
    if not isinstance(from_vertex_id, str) or from_vertex_id not in board.sample_ids:
        _ray_fail("UNKNOWN_START_VERTEX", f"Unknown canonical start: {from_vertex_id}")
    index = _ray_traversal_index(board)
    max_steps = direction["maxSteps"]
    if max_steps is None:
        max_steps = max(1, len(board.sample_ids) * len(_ORDERED_TRIANGULAR_DIRECTIONS)
                        + len(board.definition.get("seamPairs", ())) * 4)
    try:
        raw_vertex_id = _select_ray_initial_raw_copy(board, index, from_vertex_id, direction)
    except TopologyRayError as error:
        if error.code == "AMBIGUOUS_ATLAS_COPY":
            return _ray_result([from_vertex_id], [], [], "SPECIAL_VERTEX", 0)
        raise

    canonical_vertex_id = from_vertex_id
    current_direction = direction["directionIndex"]
    vertices = [canonical_vertex_id]
    edge_occurrences: list[str] = []
    seam_crossings: list[dict[str, Any]] = []
    visited_states: set[tuple[str, str, int]] = set()
    steps = 0
    while steps < max_steps:
        state = (canonical_vertex_id, raw_vertex_id, current_direction)
        if state in visited_states:
            return _ray_result(vertices, edge_occurrences, seam_crossings, "REPEATED_STATE", steps)
        visited_states.add(state)
        continuation = _ray_continuation(index, raw_vertex_id, current_direction)
        if continuation["kind"] == "regular":
            steps += 1
            raw_vertex_id = continuation["nextRawVertexId"]
            canonical_vertex_id = board.vertex_to_canonical[raw_vertex_id]
            edge_occurrences.extend(continuation["occurrenceIds"])
            vertices.append(canonical_vertex_id)
            owner = owner_by_vertex_id.get(canonical_vertex_id)
            if owner is not None:
                return _ray_result(
                    vertices, edge_occurrences, seam_crossings, "BLOCKED", steps,
                    blocked_vertex_id=canonical_vertex_id, blocked_by_player_id=owner,
                )
            if (board.definition["topology"]["movementStrategy"] == "simple-rays-v3"
                    and canonical_vertex_id in index["stopOnEntry"]):
                return _ray_result(vertices, edge_occurrences, seam_crossings, "SPECIAL_VERTEX", steps)
            continue
        if continuation["kind"] == "seam":
            steps += 1
            seam_crossings.append({
                "fromEdgeOccurrenceId": continuation["fromEdgeOccurrenceId"],
                "toEdgeOccurrenceId": continuation["toEdgeOccurrenceId"],
                "sourceVertexId": continuation["sourceRawVertexId"],
                "targetVertexId": continuation["targetRawVertexId"],
                "sourceEndpointIndex": continuation["sourceEndpointIndex"],
                "targetEndpointIndex": continuation["targetEndpointIndex"],
                "sourceDirectionState": continuation["sourceDirectionState"],
                "targetDirectionState": continuation["targetDirectionState"],
            })
            raw_vertex_id = continuation["targetRawVertexId"]
            canonical_vertex_id = board.vertex_to_canonical[raw_vertex_id]
            current_direction = continuation["targetDirectionState"]
            continue
        if continuation["kind"] == "ambiguous-seam":
            return _ray_result(vertices, edge_occurrences, seam_crossings, "SPECIAL_VERTEX", steps)
        if canonical_vertex_id in index["realBoundary"]:
            return _ray_result(vertices, edge_occurrences, seam_crossings, "REAL_BOUNDARY", steps)
        if canonical_vertex_id in index["specialVertices"]:
            return _ray_result(vertices, edge_occurrences, seam_crossings, "SPECIAL_VERTEX", steps)
        return _ray_result(vertices, edge_occurrences, seam_crossings, "NO_CONTINUATION", steps)
    return _ray_result(vertices, edge_occurrences, seam_crossings, "BUDGET_EXCEEDED", steps)


def _connection_fingerprint(connection: Mapping[str, Any]) -> str:
    forward = "|".join((
        ">".join(connection["vertices"]),
        ",".join(connection["edgeOccurrences"]),
        ",".join(
            crossing["fromEdgeOccurrenceId"] + ">" + crossing["toEdgeOccurrenceId"]
            + "@" + crossing["sourceVertexId"] + ":" + crossing["targetVertexId"]
            for crossing in connection["seamCrossings"]
        ),
    ))
    reverse = "|".join((
        ">".join(reversed(connection["vertices"])),
        ",".join(reversed(connection["edgeOccurrences"])),
        ",".join(
            crossing["toEdgeOccurrenceId"] + ">" + crossing["fromEdgeOccurrenceId"]
            + "@" + crossing["targetVertexId"] + ":" + crossing["sourceVertexId"]
            for crossing in reversed(connection["seamCrossings"])
        ),
    ))
    return forward if forward < reverse else reverse


def enumerate_connections(
    board: CompiledBoard,
    position: Mapping[str, Any],
    new_vertex_id: str,
    player_id: str,
) -> list[dict[str, Any]]:
    """Enumerate all simple directed rays from a pending canonical move.

    Different seam traversals remain separate, while exact reverse duplicates
    collapse under the same stable SHA-256 path ID as the Web implementation.
    """

    if not isinstance(player_id, str) or not player_id:
        _ray_fail("INVALID_PLAYER", "playerId must be a non-empty string.")
    coverage_by_player, owner_by_vertex_id = _normalize_ray_position(board, position)
    if not isinstance(new_vertex_id, str) or new_vertex_id not in board.sample_ids:
        _ray_fail("UNKNOWN_START_VERTEX", f"Unknown canonical start: {new_vertex_id}")
    if new_vertex_id in owner_by_vertex_id:
        return []
    pending = {"coverageByPlayer": {player: list(coverage) for player, coverage in coverage_by_player.items()}}
    pending_coverage = pending["coverageByPlayer"].setdefault(player_id, [])
    if new_vertex_id not in pending_coverage:
        pending_coverage.append(new_vertex_id)

    connections: list[dict[str, Any]] = []
    fingerprints: set[str] = set()
    for direction_index in range(len(_ORDERED_TRIANGULAR_DIRECTIONS)):
        trace = trace_ray(board, pending, new_vertex_id, {"directionIndex": direction_index})
        if (trace["stopReason"] != "BLOCKED"
                or trace.get("blockedByPlayerId") != player_id
                or trace.get("blockedVertexId") == new_vertex_id):
            continue
        connection = {
            "startVertexId": new_vertex_id,
            "endVertexId": trace["blockedVertexId"],
            "vertices": list(trace["vertices"]),
            "edgeOccurrences": list(trace["edgeOccurrences"]),
            "seamCrossings": _copy_json(trace["seamCrossings"]),
            "directionState": direction_index,
        }
        fingerprint = _connection_fingerprint(connection)
        if fingerprint in fingerprints:
            continue
        fingerprints.add(fingerprint)
        connection["pathId"] = "path:v1:" + sha256(fingerprint.encode("utf-8")).hexdigest()[:24]
        connections.append(connection)
    return sorted(connections, key=lambda connection: connection["pathId"])


def _assert_reproducible_path(board: CompiledBoard, path: Mapping[str, Any], owner: str) -> None:
    """Reject a path whose full geometry cannot be regenerated from the board.

    A restored state lacks the historical turn order needed to replay attacks
    and cuts.  This pure check nevertheless independently reconstructs the
    ray against its claimed endpoint, which catches forged occurrence lists,
    seam transports, directions, and non-geometric vertex sequences without
    pretending to reproduce unavailable history.
    """

    probe_position = {"coverageByPlayer": {owner: [path["endVertexId"]]}}
    trace = trace_ray(board, probe_position, path["startVertexId"], path["directionState"])
    expected = {
        "startVertexId": path["startVertexId"],
        "endVertexId": path["endVertexId"],
        "vertices": list(trace["vertices"]),
        "edgeOccurrences": list(trace["edgeOccurrences"]),
        "seamCrossings": trace["seamCrossings"],
        "directionState": path["directionState"],
    }
    actual = {
        key: _copy_json(path[key]) if key == "seamCrossings" else path[key]
        for key in expected
    }
    if (trace["stopReason"] != "BLOCKED" or trace.get("blockedByPlayerId") != owner
            or trace.get("blockedVertexId") != path["endVertexId"]
            or _stable_json(actual) != _stable_json(expected)):
        _match_fail("PATH_NOT_REPRODUCIBLE", path["pathId"])


class TopologyMatch:
    """A headless product adapter for canonical topology state and recovery.

    It independently reconstructs bounded Web ``simple-rays-v1`` connections
    before accepting a supplied path, then preserves canonical identity
    through scoring, export, and isolated restore.  The adapter still does not
    implement attack/cut resolution or three-point exceptions, so it remains a
    constrained headless reference rather than a replacement for the Web game
    engine.
    """

    def __init__(
        self,
        definition: Mapping[str, Any],
        players: Iterable[str] = ("BLACK", "WHITE"),
        start_player: str | None = None,
    ):
        self.board = compile_board(definition)
        if any(isinstance(value, list) for value in self.board.definition.get("startingVertices", {}).values()):
            _match_fail("MULTI_ROOT_HEADLESS_UNSUPPORTED", "Python headless match does not implement multi-root rules")
        if any(not link["manifold"] or (link["kind"] == "cycle" and link["incidentEdgeClassCount"] != 6) for link in self.board.vertex_links):
            _match_fail("SPECIAL_LINK_HEADLESS_UNSUPPORTED", "Python headless match does not implement special-link traversal")
        if self.board.definition["topology"]["movementStrategy"] != "simple-rays-v1":
            _match_fail("MOVEMENT_STRATEGY_HEADLESS_UNSUPPORTED", "Python headless match implements simple-rays-v1 only")
        self.players = self._normalize_players(players)
        selected_starts = self._select_starting_vertices()
        # Web TopologyGameEngine treats the effective start layout as gameplay
        # identity.  It chooses missing starts, writes their source IDs back to
        # the canonical definition, and recompiles before exposing boardHash.
        # Do the same here: otherwise Python could play a board whose hash did
        # not describe its actual opening position.
        self.board = compile_board(self._definition_with_frozen_starts(selected_starts))
        self.starting_vertices = self._select_starting_vertices()
        if self.starting_vertices != selected_starts:
            _match_fail("STARTING_VERTEX_FREEZE_MISMATCH")
        self.current_player = self._resolve_start_player(start_player)
        self.node_sample_ids = {player: set() for player in self.players}
        self.line_sample_ids = {player: set() for player in self.players}
        for player, vertex_id in self.starting_vertices.items():
            self.node_sample_ids[player].add(vertex_id)
        self.logic_paths: dict[str, list[dict[str, Any]]] = {player: [] for player in self.players}
        self.history_hashes: set[str] = set()
        self.consecutive_passes = 0
        self.pass_history: list[dict[str, Any]] = []
        self.resigned_players: set[str] = set()
        self.game_over = False
        self.turn_count = 0
        self.position_revision = 0
        self.history_hashes.add(self._state_hash())

    @staticmethod
    def _normalize_players(players: Iterable[str]) -> tuple[str, ...]:
        if isinstance(players, str):
            _match_fail("INVALID_PLAYERS", "players must be an iterable of stable identifiers")
        values = tuple(players)
        if len(values) < 2 or len(values) > 6:
            _match_fail("INVALID_PLAYER_COUNT", "a topology match needs two to six players")
        if any(not _is_stable_identifier(player) for player in values):
            _match_fail("INVALID_PLAYER_ID", "player IDs must be stable ASCII identifiers")
        if len(set(values)) != len(values):
            _match_fail("DUPLICATE_PLAYER_ID", "player IDs must be unique")
        return values

    def _select_starting_vertices(self) -> dict[str, str]:
        # ``compareStableIdentifiers`` in the Web engine is ordinary ASCII
        # string comparison, so keep the candidate order identical even when
        # canonical IDs reach two digits.
        available = sorted(self.board.sample_ids)
        starts: dict[str, str] = {}
        compiled_starts = {
            player: self.board.vertex_to_canonical[vertex_id[0] if isinstance(vertex_id, list) else vertex_id]
            for player, vertex_id in self.board.definition.get("startingVertices", {}).items()
            if player in self.players
        }
        for player in self.players:
            candidate = compiled_starts.get(player)
            if candidate is not None:
                canonical = candidate
                if canonical in starts.values():
                    _match_fail("DUPLICATE_START_VERTEX", player)
                starts[player] = canonical
                available.remove(canonical)
        for player in self.players:
            if player not in starts:
                if not available:
                    _match_fail("INSUFFICIENT_START_VERTICES")
                if not starts:
                    starts[player] = available.pop(0)
                    continue
                best = available[0]
                best_distance = -1
                for candidate in available:
                    distances = [self._graph_distance(source, candidate) for source in starts.values()]
                    minimum_distance = min(distances) if distances else -1
                    if minimum_distance > best_distance or (
                        minimum_distance == best_distance and candidate < best
                    ):
                        best = candidate
                        best_distance = minimum_distance
                starts[player] = best
                available.remove(best)
        return starts

    def _graph_distance(self, source: str, destination: str) -> int:
        """Return graph distance using the same unweighted quotient graph as Web."""

        if source == destination:
            return 0
        distances = {source: 0}
        queue = deque([source])
        while queue:
            current = queue.popleft()
            for neighbor in self.board.adjacency[current]:
                if neighbor in distances:
                    continue
                distance = distances[current] + 1
                if neighbor == destination:
                    return distance
                distances[neighbor] = distance
                queue.append(neighbor)
        # Valid definitions are connected, but preserve Web's non-reachable
        # ordering should a future permissive format make this reachable.
        return -1

    def _definition_with_frozen_starts(self, starts: Mapping[str, str]) -> dict[str, Any]:
        """Materialize canonical starts as raw IDs in a fresh board definition."""

        definition = _copy_json(self.board.definition)
        source_by_canonical = {
            canonical_id: members[0]
            for canonical_id, members in self.board.canonical_members.items()
        }
        try:
            definition["startingVertices"] = {
                player: source_by_canonical[starts[player]] for player in self.players
            }
        except KeyError as error:
            _match_fail("UNKNOWN_START_VERTEX", str(error))
        return definition

    def _resolve_start_player(self, start_player: str | None) -> str:
        if start_player is None:
            return self.players[0]
        if start_player not in self.players:
            _match_fail("UNKNOWN_START_PLAYER", str(start_player))
        return start_player

    def _canonical_vertex_id(self, vertex_id: str) -> str:
        if not isinstance(vertex_id, str):
            _match_fail("INVALID_TOPOLOGY_VERTEX", "vertex ID must be text")
        if vertex_id in self.board.sample_ids:
            return vertex_id
        canonical = self.board.vertex_to_canonical.get(vertex_id)
        if canonical is None:
            _match_fail("UNKNOWN_TOPOLOGY_VERTEX", vertex_id)
        return canonical

    def _coverage_by_player(self) -> dict[str, set[str]]:
        return {
            player: set(self.node_sample_ids[player]) | set(self.line_sample_ids[player])
            for player in self.players
        }

    def _owner_of(self, vertex_id: str) -> str | None:
        for player, coverage in self._coverage_by_player().items():
            if vertex_id in coverage:
                return player
        return None

    def _next_active_player(self, current: str) -> str | None:
        active = [player for player in self.players if player not in self.resigned_players]
        if not active:
            return None
        offset = self.players.index(current)
        for step in range(1, len(self.players) + 1):
            candidate = self.players[(offset + step) % len(self.players)]
            if candidate in active:
                return candidate
        return None

    def _state_payload(self) -> dict[str, Any]:
        return {
            "boardHash": self.board.board_hash,
            "players": list(self.players),
            "startingVertices": {player: self.starting_vertices[player] for player in self.players},
            "currentPlayer": self.current_player,
            "nodeSampleIds": {player: sorted(self.node_sample_ids[player]) for player in self.players},
            "lineSampleIds": {player: sorted(self.line_sample_ids[player]) for player in self.players},
            "logicPaths": {
                player: sorted((_copy_json(path) for path in self.logic_paths[player]), key=lambda item: item["pathId"])
                for player in self.players
            },
            "consecutivePasses": self.consecutive_passes,
            "passHistory": _copy_json(self.pass_history),
            "resignedPlayers": sorted(self.resigned_players),
            "gameOver": self.game_over,
            "turnCount": self.turn_count,
            "positionRevision": self.position_revision,
        }

    def _state_hash(self) -> str:
        return sha256(_stable_json(self._state_payload()).encode("utf-8")).hexdigest()

    def _assert_current_turn(self, player: str | None) -> str:
        actor = self.current_player if player is None else player
        if self.game_over:
            _match_fail("GAME_OVER")
        if actor != self.current_player:
            _match_fail("NOT_CURRENT_PLAYER", str(actor))
        if actor in self.resigned_players:
            _match_fail("RESIGNED_PLAYER", actor)
        return actor

    def _validate_paths(self, player: str, new_vertex_id: str, paths: Iterable[Mapping[str, Any]]) -> list[dict[str, Any]]:
        validated: list[dict[str, Any]] = []
        known_path_ids = {path["pathId"] for values in self.logic_paths.values() for path in values}
        known_nodes = self.node_sample_ids[player]
        available_paths = {
            path["pathId"]: {
                **path,
                "owner": player,
            }
            for path in enumerate_connections(
                self.board,
                {"coverageByPlayer": {
                    candidate: sorted(coverage)
                    for candidate, coverage in self._coverage_by_player().items()
                }},
                new_vertex_id,
                player,
            )
        }
        for index, raw_path in enumerate(paths):
            if not isinstance(raw_path, Mapping):
                _match_fail("INVALID_LOGIC_PATH", f"paths[{index}] must be an object")
            normalized_input = _copy_json(raw_path)
            vertices = normalized_input.get("vertices")
            path_id = normalized_input.get("pathId")
            if not _is_stable_identifier(path_id) or path_id in known_path_ids:
                _match_fail("DUPLICATE_PATH_ID", str(path_id))
            if not isinstance(vertices, list) or len(vertices) < 2:
                _match_fail("INVALID_LOGIC_PATH", str(path_id))
            normalized_input["vertices"] = [self._canonical_vertex_id(value) for value in vertices]
            for endpoint in ("startVertexId", "endVertexId"):
                if endpoint in normalized_input:
                    normalized_input[endpoint] = self._canonical_vertex_id(normalized_input[endpoint])
            normalized = _normalize_logic_path(
                self.board, normalized_input, player, require_complete=False,
            )
            canonical_vertices = normalized["vertices"]
            if canonical_vertices[0] != new_vertex_id:
                _match_fail("PATH_ENDPOINT_MISMATCH", str(path_id))
            opposite = canonical_vertices[-1]
            if opposite not in known_nodes:
                _match_fail("PATH_ENDPOINT_NOT_OWNED", str(path_id))
            for vertex_id in canonical_vertices:
                owner = self._owner_of(vertex_id)
                if owner is not None and owner != player:
                    _match_fail("PATH_CROSSES_ENEMY", str(path_id))
            expected = available_paths.get(path_id)
            if expected is None or _stable_json(normalized) != _stable_json(expected):
                _match_fail("PATH_NOT_REPRODUCIBLE", str(path_id))
            validated.append(normalized)
            known_path_ids.add(path_id)
        return validated

    def apply_move(
        self,
        vertex_id: str,
        player: str | None = None,
        verified_paths: Iterable[Mapping[str, Any]] = (),
    ) -> dict[str, Any]:
        """Place one canonical node and accept only exactly reproducible paths.

        ``verified_paths`` remains explicit so callers can preserve the action
        document they received, but every candidate is compared with the local
        bounded ray enumerator against the pre-move position.
        """

        actor = self._assert_current_turn(player)
        canonical = self._canonical_vertex_id(vertex_id)
        if self._owner_of(canonical) is not None:
            _match_fail("OCCUPIED_TOPOLOGY_VERTEX", canonical)
        paths = self._validate_paths(actor, canonical, verified_paths)
        snapshot = {
            "nodes": set(self.node_sample_ids[actor]),
            "lines": set(self.line_sample_ids[actor]),
            "paths": list(self.logic_paths[actor]),
            "consecutivePasses": self.consecutive_passes,
            "turnCount": self.turn_count,
            "positionRevision": self.position_revision,
            "currentPlayer": self.current_player,
        }

        self.node_sample_ids[actor].add(canonical)
        for path in paths:
            self.logic_paths[actor].append(path)
            self.line_sample_ids[actor].update(path["vertices"])
        self.consecutive_passes = 0
        self.turn_count += 1
        self.position_revision += 1
        self.current_player = self._next_active_player(actor)
        state_hash = self._state_hash()
        if state_hash in self.history_hashes:
            # No mutation survives a Superko rejection.
            self.node_sample_ids[actor] = snapshot["nodes"]
            self.line_sample_ids[actor] = snapshot["lines"]
            self.logic_paths[actor] = snapshot["paths"]
            self.consecutive_passes = snapshot["consecutivePasses"]
            self.turn_count = snapshot["turnCount"]
            self.position_revision = snapshot["positionRevision"]
            self.current_player = snapshot["currentPlayer"]
            _match_fail("SUPERKO_VIOLATION", canonical)
        self.history_hashes.add(state_hash)
        return {"type": "move", "player": actor, "vertexId": canonical, "paths": _copy_json(paths)}

    def pass_turn(self, player: str | None = None) -> dict[str, Any]:
        actor = self._assert_current_turn(player)
        self.consecutive_passes += 1
        self.turn_count += 1
        self.position_revision += 1
        self.pass_history.append({"player": actor, "turn": self.turn_count})
        active_count = len([candidate for candidate in self.players if candidate not in self.resigned_players])
        if self.consecutive_passes >= active_count:
            self.game_over = True
            self.current_player = None
        else:
            self.current_player = self._next_active_player(actor)
        self.history_hashes.add(self._state_hash())
        return {"type": "pass", "player": actor}

    def resign(self, player: str | None = None) -> dict[str, Any]:
        actor = self._assert_current_turn(player)
        self.resigned_players.add(actor)
        self.turn_count += 1
        self.position_revision += 1
        active = [candidate for candidate in self.players if candidate not in self.resigned_players]
        self.game_over = len(active) <= 1
        self.current_player = None if self.game_over else self._next_active_player(actor)
        self.history_hashes.add(self._state_hash())
        return {"type": "resign", "player": actor}

    def territory(self, player: str) -> dict[str, Any]:
        if player not in self.players:
            _match_fail("UNKNOWN_PLAYER", str(player))
        return compute_territory(self.board, {"owners": self._coverage_by_player()}, player)

    def scores(self) -> dict[str, int]:
        return {player: self.territory(player)["area"] for player in self.players}

    def export_state(self) -> dict[str, Any]:
        """Return JSON-only state suitable for replay/export; no Map/Set leaks."""

        document = {
            "format": TOPOLOGY_MATCH_STATE_FORMAT,
            "stateVersion": TOPOLOGY_MATCH_STATE_VERSION,
            "boardDefinition": _copy_json(self.board.definition),
            "boardHash": self.board.board_hash,
            **self._state_payload(),
            "historyHashes": sorted(self.history_hashes),
        }
        return _copy_json(document)

    @classmethod
    def restore_state(cls, document: Mapping[str, Any]) -> "TopologyMatch":
        """Decode a complete state in isolation, returning no partial match on error."""

        if not isinstance(document, Mapping):
            _match_fail("INVALID_MATCH_STATE", "state must be an object")
        required = {
            "format", "stateVersion", "boardDefinition", "boardHash", "players", "startingVertices",
            "currentPlayer", "nodeSampleIds", "lineSampleIds", "logicPaths", "historyHashes",
            "consecutivePasses", "passHistory", "resignedPlayers", "gameOver", "turnCount", "positionRevision",
        }
        if set(document) != required:
            _match_fail("INVALID_MATCH_STATE_KEYS")
        if document["format"] != TOPOLOGY_MATCH_STATE_FORMAT or document["stateVersion"] != TOPOLOGY_MATCH_STATE_VERSION:
            _match_fail("UNSUPPORTED_MATCH_STATE")
        board = compile_board(document["boardDefinition"])
        if any(isinstance(value, list) for value in board.definition.get("startingVertices", {}).values()):
            _match_fail("MULTI_ROOT_HEADLESS_UNSUPPORTED", "Python headless match does not implement multi-root rules")
        if any(not link["manifold"] or (link["kind"] == "cycle" and link["incidentEdgeClassCount"] != 6) for link in board.vertex_links):
            _match_fail("SPECIAL_LINK_HEADLESS_UNSUPPORTED", "Python headless match does not implement special-link traversal")
        if document["boardHash"] != board.board_hash:
            _match_fail("BOARD_HASH_MISMATCH")
        instance = cls.__new__(cls)
        instance.board = board
        instance.players = cls._normalize_players(document["players"])
        sample_ids = set(board.sample_ids)
        starts = document["startingVertices"]
        if not isinstance(starts, Mapping) or set(starts) != set(instance.players):
            _match_fail("INVALID_STARTING_VERTICES")
        instance.starting_vertices = {}
        for player in instance.players:
            vertex_id = starts[player]
            if not isinstance(vertex_id, str) or vertex_id not in sample_ids:
                _match_fail("UNKNOWN_START_VERTEX", player)
            if vertex_id in instance.starting_vertices.values():
                _match_fail("DUPLICATE_START_VERTEX", player)
            instance.starting_vertices[player] = vertex_id
        instance.current_player = document["currentPlayer"]
        if instance.current_player is not None and instance.current_player not in instance.players:
            _match_fail("INVALID_CURRENT_PLAYER")
        instance.node_sample_ids = cls._restore_sample_sets(document["nodeSampleIds"], instance.players, sample_ids, "nodeSampleIds")
        instance.line_sample_ids = cls._restore_sample_sets(document["lineSampleIds"], instance.players, sample_ids, "lineSampleIds")
        for player, vertex_id in instance.starting_vertices.items():
            if vertex_id not in instance.node_sample_ids[player]:
                _match_fail("MISSING_START_NODE", player)
        if any(instance.node_sample_ids[left] & instance.node_sample_ids[right]
               or instance.line_sample_ids[left] & instance.line_sample_ids[right]
               or instance.node_sample_ids[left] & instance.line_sample_ids[right]
               for offset, left in enumerate(instance.players) for right in instance.players[offset + 1:]):
            _match_fail("POSITION_OVERLAP")
        instance.logic_paths = cls._restore_paths(document["logicPaths"], instance.players, board)
        for player, paths in instance.logic_paths.items():
            expected_line_samples: set[str] = set()
            for path in paths:
                if (path["startVertexId"] not in instance.node_sample_ids[player]
                        or path["endVertexId"] not in instance.node_sample_ids[player]):
                    _match_fail("PATH_ENDPOINT_NOT_OWNED", path["pathId"])
                for vertex_id in path["vertices"]:
                    owner = instance._owner_of(vertex_id)
                    if owner is not None and owner != player:
                        _match_fail("PATH_CROSSES_ENEMY", path["pathId"])
                expected_line_samples.update(path["vertices"])
            if instance.line_sample_ids[player] != expected_line_samples:
                _match_fail("LOGIC_PATH_COVERAGE_MISMATCH", player)
        if not isinstance(document["historyHashes"], list):
            _match_fail("INVALID_HISTORY_HASHES")
        instance.history_hashes = set(document["historyHashes"])
        if not instance.history_hashes or not all(isinstance(value, str) for value in instance.history_hashes):
            _match_fail("INVALID_HISTORY_HASHES")
        instance.consecutive_passes = document["consecutivePasses"]
        if not isinstance(document["passHistory"], list) or not isinstance(document["resignedPlayers"], list):
            _match_fail("INVALID_MATCH_STATE")
        instance.pass_history = _copy_json(document["passHistory"])
        instance.resigned_players = set(document["resignedPlayers"])
        instance.game_over = document["gameOver"]
        instance.turn_count = document["turnCount"]
        instance.position_revision = document["positionRevision"]
        if (not isinstance(instance.consecutive_passes, int) or instance.consecutive_passes < 0
                or not isinstance(instance.pass_history, list)
                or not instance.resigned_players <= set(instance.players)
                or not isinstance(instance.game_over, bool)
                or not isinstance(instance.turn_count, int) or instance.turn_count < 0
                or not isinstance(instance.position_revision, int) or instance.position_revision < 0):
            _match_fail("INVALID_MATCH_STATE")
        if instance._state_hash() not in instance.history_hashes:
            _match_fail("HISTORY_HASH_MISMATCH")
        return instance

    @staticmethod
    def _restore_sample_sets(raw: Any, players: tuple[str, ...], sample_ids: set[str], label: str) -> dict[str, set[str]]:
        if not isinstance(raw, Mapping) or set(raw) != set(players):
            _match_fail("INVALID_MATCH_STATE", label)
        result: dict[str, set[str]] = {}
        for player in players:
            values = raw[player]
            if not isinstance(values, list) or any(not isinstance(value, str) or value not in sample_ids for value in values):
                _match_fail("UNKNOWN_TOPOLOGY_VERTEX", label + "." + player)
            if len(values) != len(set(values)):
                _match_fail("DUPLICATE_POSITION_COVERAGE", label + "." + player)
            result[player] = set(values)
        return result

    @staticmethod
    def _restore_paths(raw: Any, players: tuple[str, ...], board: CompiledBoard) -> dict[str, list[dict[str, Any]]]:
        if not isinstance(raw, Mapping) or set(raw) != set(players):
            _match_fail("INVALID_MATCH_STATE", "logicPaths")
        result: dict[str, list[dict[str, Any]]] = {}
        path_ids: set[str] = set()
        for player in players:
            values = raw[player]
            if not isinstance(values, list):
                _match_fail("INVALID_LOGIC_PATH", player)
            restored = []
            for path in values:
                normalized = _normalize_logic_path(board, path, player, require_complete=True)
                if normalized["pathId"] in path_ids:
                    _match_fail("DUPLICATE_PATH_ID", normalized["pathId"])
                restored.append(normalized)
                path_ids.add(normalized["pathId"])
            result[player] = restored
        return result
