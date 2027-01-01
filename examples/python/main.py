def double(value):
    if value < 0:
        raise ValueError("Expected a non-negative number")
    return add(value, value)


def add(a, b):
    return a + b


def unused():
    return None
