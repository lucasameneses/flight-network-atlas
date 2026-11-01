import pytest

from pipeline.validate_exports import validate_routes


def record(**kwargs):
    data = {"year": 2025, "origin": "SBFZ", "destination": "SBGR", "passengers": 10, "departures": 2}
    return data | kwargs


def test_valid_routes():
    validate_routes([record()], 2025)


@pytest.mark.parametrize("changes", [{"passengers": -1}, {"departures": True}, {"year": 2024}, {"origin": "SBGR"}])
def test_rejects_invalid_routes(changes):
    with pytest.raises(ValueError):
        validate_routes([record(**changes)], 2025)


def test_duplicate_directional_route_rejected():
    with pytest.raises(ValueError, match="duplicate"):
        validate_routes([record(), record()], 2025)
