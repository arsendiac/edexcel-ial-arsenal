"""What both cutters (segment.py and maths/segment.py) do to a crop's picture before it is saved."""


def erase_frame_line(img):
    """Paint out the line of the page's printed frame where a question crop's left edge touches it: on many 2019
    to 2021 papers the frame sits just inside the column the crops are cut from. It is 1 to 3 pixels wide and
    starts at the first pixel (or, WMA13 January 2020, the second), with white paper after it; a wider grey band
    is a scan's shadow and is left for a person. Never call it on a mark-scheme crop: a line at that edge is the
    table's border. `img` is greyscale and is changed in place. Returns whether there was a line."""
    if img.width < 10:
        return False
    grey = lambda x: sum(img.crop((x, 0, x + 1, img.height)).histogram()[:235]) / img.height
    clear = 3 if grey(0) > 0.8 else 5 if grey(2) > 0.8 else 0
    if not clear or grey(clear) > 0.2:
        return False
    img.paste(255, (0, 0, clear, img.height))
    img.paste(255, (0, max(img.height - 5, 0), 8, img.height))      # some crops end at the frame's rounded corner
    return True
