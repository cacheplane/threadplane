import pytest


@pytest.mark.smoke
def test_state_declares_itinerary_channel():
    from src.graph import State
    assert "itinerary" in State.__annotations__
