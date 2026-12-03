# Frame comparison fixtures

The `lerobot-v3` directory is a small synthetic dataset with three four-frame episodes, two tasks, two data shards and two episode-index shards. The selected block-picking trials (#1 and #2) begin partway through the global row index. Their first state components differ by 10 native units, their second by 3. The top camera changes from black to white across the two trials. The wrist camera stays black and its episodes occupy different file offsets from the top camera. H.264 MP4 and VP9 WebM encodings exercise the codecs available to each test browser.

Both clips contain 16 frames at 8 frames per second. `black` is a 64 × 48 black field. `right-half` is 128 × 72. At frame 8 its right half turns white and stays white. Each clip is provided as H.264 MP4 and VP9 WebM for different browser decoders.

The default shared crop removes 16 pixels from either side of the wider clip. Exactly half the comparison grid changes at 1.00 s. At 4 pairs per second, the expected scores at 0, 0.25, …, 2.00 s are 0, 0, 0, 0, 50, 50, 50, 50, 50 percent before codec rounding. Trapezoidal weighting of these nine samples gives 28.125 percent. The continuous step function has a mean of 25 percent. This difference illustrates the effect of sampling a sudden change.

The clips store limited-range YUV. Different decoders can return slightly different 8-bit RGB levels for white. The browser test reads the dark and light fields in both exported source images and independently recomputes the expected values for all nine CSV rows. The raw RGBA unit test uses exact black and white.
