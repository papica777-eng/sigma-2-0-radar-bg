"""NAsvetlo Broadcast Studio v4.0 — Native Mojo 1.1.0 SIMD Audio & Motion Backdrop Engine."""
from std.sys import argv
from std.math import sin, cos, exp, sqrt, atan2

comptime PI: Float64 = 3.14159265358979323846
comptime TWO_PI: Float64 = 6.28318530717958647692
comptime PI32: Float32 = 3.14159265358979323846
comptime TWO_PI32: Float32 = 6.28318530717958647692


def push_u32_le(mut buf: List[UInt8], v: UInt32):
    buf.append(UInt8(v & 0xFF))
    buf.append(UInt8((v >> 8) & 0xFF))
    buf.append(UInt8((v >> 16) & 0xFF))
    buf.append(UInt8((v >> 24) & 0xFF))


def push_u16_le(mut buf: List[UInt8], v: UInt16):
    buf.append(UInt8(v & 0xFF))
    buf.append(UInt8((v >> 8) & 0xFF))


def synthesize_audio(out_path: String, dur_sec: Float64, impacts_csv: String) raises:
    var sample_rate: Int = 24000
    var num_samples: Int = Int(dur_sec * Float64(sample_rate))
    if num_samples < 2400:
        num_samples = 2400

    # Parse impact timestamps
    var impacts = List[Float64]()
    if impacts_csv.byte_length() > 0:
        var parts = impacts_csv.split(",")
        for i in range(len(parts)):
            var s = String(parts[i].strip())
            if s.byte_length() > 0:
                impacts.append(Float64(s))
    if len(impacts) == 0:
        impacts.append(0.25)

    var n_imp = len(impacts)
    var fade_out_start = dur_sec - 1.35
    if fade_out_start < 0.5:
        fade_out_start = 0.5

    var imp_ptr = impacts.unsafe_ptr()
    var inv_sr: Float64 = 1.0 / Float64(sample_rate)

    var data_bytes: UInt32 = UInt32(num_samples * 2)
    var buf = List[UInt8](capacity=44 + num_samples * 2)

    # WAV RIFF header (24kHz, 16-bit PCM mono)
    buf.append(UInt8(ord("R")))
    buf.append(UInt8(ord("I")))
    buf.append(UInt8(ord("F")))
    buf.append(UInt8(ord("F")))
    push_u32_le(buf, 36 + data_bytes)
    buf.append(UInt8(ord("W")))
    buf.append(UInt8(ord("A")))
    buf.append(UInt8(ord("V")))
    buf.append(UInt8(ord("E")))

    buf.append(UInt8(ord("f")))
    buf.append(UInt8(ord("m")))
    buf.append(UInt8(ord("t")))
    buf.append(UInt8(ord(" ")))
    push_u32_le(buf, 16)
    push_u16_le(buf, 1)
    push_u16_le(buf, 1)
    push_u32_le(buf, UInt32(sample_rate))
    push_u32_le(buf, UInt32(sample_rate * 2))
    push_u16_le(buf, 2)
    push_u16_le(buf, 16)

    buf.append(UInt8(ord("d")))
    buf.append(UInt8(ord("a")))
    buf.append(UInt8(ord("t")))
    buf.append(UInt8(ord("a")))
    push_u32_le(buf, data_bytes)

    var lp: Float64 = 0.0
    var alpha: Float64 = 0.11
    for i in range(num_samples):
        var t = Float64(i) * inv_sr
        var pad = (
            0.18 * sin(TWO_PI * 55.0 * t) * (0.72 + 0.28 * sin(TWO_PI * 0.32 * t))
            + 0.11 * sin(TWO_PI * 82.41 * t) * (0.68 + 0.32 * cos(TWO_PI * 0.48 * t))
            + 0.06 * sin(TWO_PI * 130.81 * t) * (0.55 + 0.45 * sin(TWO_PI * 0.22 * t))
        )
        var beat_t = t - Float64(Int(t * 2.0)) * 0.5
        var pulse = 0.16 * exp(-16.0 * beat_t) * sin(TWO_PI * 92.0 * beat_t)

        var imp_sum: Float64 = 0.0
        for k in range(n_imp):
            var ti = imp_ptr[unsafe_offset=k]
            if t >= ti:
                var dt = t - ti
                if dt < 1.2:
                    var freq = 66.0 - 22.0 * dt
                    if freq < 38.0:
                        freq = 38.0
                    imp_sum += 0.46 * exp(-7.2 * dt) * sin(TWO_PI * freq * dt)

        var env: Float64 = 1.0
        if t < 0.35:
            env = t / 0.35
        elif t > fade_out_start:
            var rem = (dur_sec - t) / 1.35
            if rem < 0.0:
                rem = 0.0
            env = rem

        var sample = (pad + pulse + imp_sum) * env * 0.24
        lp = lp + alpha * (sample - lp)
        var s = lp
        if s > 0.98:
            s = 0.98
        elif s < -0.98:
            s = -0.98
        var iv = Int(s * 32767.0)
        var u16 = UInt16(iv & 0xFFFF)
        buf.append(UInt8(u16 & 0xFF))
        buf.append(UInt8((u16 >> 8) & 0xFF))

    with open(out_path, "w") as f:
        f.write_bytes(buf)


def clamp_u8(v: Float32) -> UInt8:
    if v <= 0.0:
        return UInt8(0)
    if v >= 255.0:
        return UInt8(255)
    return UInt8(Int(v))


def render_backdrop(out_path: String, dur_sec: Float64, fps: Int) raises:
    """Render 270x480 30fps RGB24 animated obsidian radar + orbiting network constellation + progress bar."""
    var W: Int = 270
    var H: Int = 480
    var total_frames: Int = Int(dur_sec * Float64(fps)) + 2
    if total_frames < 30:
        total_frames = 30

    var frame_bytes: Int = W * H * 3
    var frame = List[UInt8](length=frame_bytes, fill=0)

    var num_nodes: Int = 14
    var node_x = List[Float32](length=num_nodes, fill=0.0)
    var node_y = List[Float32](length=num_nodes, fill=0.0)
    var node_r = List[Float32](length=num_nodes, fill=0.0)
    var node_g = List[Float32](length=num_nodes, fill=0.0)
    var node_b = List[Float32](length=num_nodes, fill=0.0)

    var active_idx = List[Int](length=num_nodes, fill=0)

    var cx: Float32 = 135.0
    var cy: Float32 = 255.0

    with open(out_path, "w") as f:
        for fr in range(total_frames):
            var t: Float32 = Float32(fr) / Float32(fps)
            var prog: Float32 = Float32(fr) / Float32(total_frames - 1)
            var prog_x: Int = Int(prog * Float32(W))
            var sweep_angle: Float32 = (t * 0.72) % TWO_PI32

            for n in range(num_nodes):
                var nf = Float32(n)
                var orb_r: Float32 = 42.5 + Float32(n % 4) * 26.0 + 7.0 * sin(t * 0.8 + nf)
                var speed: Float32 = 0.22 + Float32(n % 3) * 0.09
                if n % 2 == 1:
                    speed = -speed
                var ang: Float32 = nf * 0.93 + t * speed
                node_x[n] = cx + orb_r * cos(ang)
                node_y[n] = cy + orb_r * 1.18 * sin(ang)
                var ctype = n % 4
                if ctype == 0:
                    node_r[n] = 239.0
                    node_g[n] = 68.0
                    node_b[n] = 68.0
                elif ctype == 1:
                    node_r[n] = 250.0
                    node_g[n] = 204.0
                    node_b[n] = 21.0
                elif ctype == 2:
                    node_r[n] = 56.0
                    node_g[n] = 189.0
                    node_b[n] = 248.0
                else:
                    node_r[n] = 16.0
                    node_g[n] = 185.0
                    node_b[n] = 129.0

            var f_ptr = frame.unsafe_ptr()
            var nx_ptr = node_x.unsafe_ptr()
            var ny_ptr = node_y.unsafe_ptr()
            var nr_ptr = node_r.unsafe_ptr()
            var ng_ptr = node_g.unsafe_ptr()
            var nb_ptr = node_b.unsafe_ptr()
            var act_ptr = active_idx.unsafe_ptr()

            for y in range(H):
                var row_off = y * W * 3
                var yf = Float32(y)
                var dy = yf - cy
                var dy2 = dy * dy

                if y < 2:
                    for x in range(W):
                        var p = row_off + x * 3
                        if x <= prog_x:
                            var frac = Float32(x) / Float32(W)
                            f_ptr[unsafe_offset=p] = clamp_u8(239.0 + frac * 16.0)
                            f_ptr[unsafe_offset=p + 1] = clamp_u8(68.0 + frac * 149.0)
                            f_ptr[unsafe_offset=p + 2] = clamp_u8(68.0 - frac * 12.0)
                        else:
                            f_ptr[unsafe_offset=p] = UInt8(15)
                            f_ptr[unsafe_offset=p + 1] = UInt8(23)
                            f_ptr[unsafe_offset=p + 2] = UInt8(42)
                    continue

                # Pre-filter orbiting nodes within 12px vertically of this scanline
                var n_act: Int = 0
                for n in range(num_nodes):
                    var ndy = yf - ny_ptr[unsafe_offset=n]
                    if ndy > -12.0 and ndy < 12.0:
                        act_ptr[unsafe_offset=n_act] = n
                        n_act += 1

                var y_beam_base: Float32 = -yf * 0.69 + 55.0
                var y_fade: Float32 = (1.0 - yf / 480.0) * 0.55
                var in_radar_y: Bool = dy2 < 15129.0  # 123^2

                for x in range(W):
                    var xf = Float32(x)
                    var dx = xf - cx
                    var dist2 = dx * dx + dy2
                    var dist = sqrt(dist2)

                    var vig: Float32 = 1.0 - dist * 0.003125
                    if vig < 0.0:
                        vig = 0.0
                    var r: Float32 = 3.0 + 10.0 * vig
                    var g: Float32 = 11.0 + 18.0 * vig
                    var b: Float32 = 20.0 + 30.0 * vig

                    var beam_d = xf * 0.72 + y_beam_base
                    if beam_d > -70.0 and beam_d < 70.0:
                        var b_int = (1.0 - (beam_d * beam_d) * 0.00020408) * y_fade
                        if b_int > 0.0:
                            r += b_int * 28.0
                            g += b_int * 32.0
                            b += b_int * 40.0

                    if in_radar_y and dist < 123.0:
                        var d1 = dist - 47.5
                        var d2 = dist - 82.5
                        var d3 = dist - 117.5
                        if (d1 > -0.8 and d1 < 0.8) or (d2 > -0.8 and d2 < 0.8) or (d3 > -0.8 and d3 < 0.8):
                            r += 18.0
                            g += 30.0
                            b += 46.0

                        if dist > 4.0:
                            var ang = atan2(dy, dx)
                            if ang < 0.0:
                                ang += TWO_PI32
                            var diff = sweep_angle - ang
                            if diff < 0.0:
                                diff += TWO_PI32
                            if diff < 0.65:
                                var s_glow = (1.0 - diff * 1.5384615) * (1.0 - dist * 0.0076923)
                                r += s_glow * 52.0
                                g += s_glow * 26.0
                                b += s_glow * 14.0

                    for a in range(n_act):
                        var n = act_ptr[unsafe_offset=a]
                        var ndx = xf - nx_ptr[unsafe_offset=n]
                        var ndy = yf - ny_ptr[unsafe_offset=n]
                        var d2n = ndx * ndx + ndy * ndy
                        if d2n < 144.0:
                            var glow = exp(-d2n * 0.035) * 0.82
                            r += glow * nr_ptr[unsafe_offset=n]
                            g += glow * ng_ptr[unsafe_offset=n]
                            b += glow * nb_ptr[unsafe_offset=n]

                    var p = row_off + x * 3
                    f_ptr[unsafe_offset=p] = clamp_u8(r)
                    f_ptr[unsafe_offset=p + 1] = clamp_u8(g)
                    f_ptr[unsafe_offset=p + 2] = clamp_u8(b)

            f.write_bytes(frame)


def main() raises:
    var args = argv()
    if len(args) < 4:
        print("Usage: mojo_reels_engine <audio|backdrop> <out_path> <dur_sec> [impacts_csv|fps]")
        return

    var mode = String(args[1])

    if mode == "audio":
        var out_path = String(args[2])
        var dur_sec = Float64(String(args[3]))
        var imp_csv = String("0.25")
        if len(args) >= 5:
            imp_csv = String(args[4])
        synthesize_audio(out_path, dur_sec, imp_csv)
        print("[MOJO-SIMD] Audio synthesized:", out_path)
    elif mode == "backdrop":
        var out_path = String(args[2])
        var dur_sec = Float64(String(args[3]))
        var fps: Int = 30
        if len(args) >= 5:
            fps = Int(String(args[4]))
        render_backdrop(out_path, dur_sec, fps)
        print("[MOJO-SIMD] Backdrop rendered:", out_path)
    elif mode == "both":
        # Usage: both <wav_path> <rgb_path> <dur_sec> <impacts_csv> <fps>
        if len(args) < 7:
            print("Usage: mojo_reels_engine both <wav_path> <rgb_path> <dur_sec> <impacts_csv> <fps>")
            return
        var wav_path = String(args[2])
        var rgb_path = String(args[3])
        var d_sec = Float64(String(args[4]))
        var imp_csv = String(args[5])
        var fps = Int(String(args[6]))
        synthesize_audio(wav_path, d_sec, imp_csv)
        render_backdrop(rgb_path, d_sec, fps)
        print("[MOJO-SIMD] Audio + Backdrop rendered:", wav_path, rgb_path)
    else:
        print("Unknown mode:", mode)
