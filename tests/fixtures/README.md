# Frame comparison fixtures

Both clips contain 16 frames at 8 frames per second. `black` is a 64 × 48 black field. `right-half` is 128 × 72. At frame 8 its right half turns white and stays white. Each clip is provided as H.264 MP4 and VP9 WebM for different browser decoders.

The default shared crop removes 16 pixels from either side of the wider clip. Exactly half the comparison grid changes at 1.00 s. At 4 pairs per second, the expected scores at 0, 0.25, …, 2.00 s are 0, 0, 0, 0, 50, 50, 50, 50, 50 percent before codec rounding. Trapezoidal weighting of these nine samples gives 28.125 percent. The continuous step function has a mean of 25 percent. This difference illustrates the effect of sampling a sudden change.
