// audio_probe.cpp — <Video> audio spike probe (temporary, not part of the framework).
// Plays audio-only files through video::Player in real time with a stand-in mixer,
// and measures what actually reaches the mixer: frames consumed, RMS/peak, and the
// tone frequency (Goertzel) so silence passing through cannot fake a pass.
// --coexist mode routes the player's ring into the REAL hui::audio::Mixer and plays
// a Sound clip (2000 Hz, 0.5 s) mid-song, proving music + UI sound mix together.
// Usage:
//   audio_probe <file>...            one line of measurements per file, exit 0 iff all pass
//   audio_probe --coexist <mp3file>  music + Sound clip coexistence check
// Modelled on tools/tests/video_client.cpp (same stand-in mixer / video_audio stubs).
#include "audio_sink.hpp"
#include "burst_ring.hpp"
#include "iec61937.hpp"
#include "video_audio.hpp"
#include "video_player.hpp"
#include "audio/mixer.hpp"
#include "audio/stream_ring.hpp"

#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace {
constexpr double kPi = 3.14159265358979323846;
constexpr int kRate = 48000;

std::int64_t now_us() {
  return std::chrono::duration_cast<std::chrono::microseconds>(
             std::chrono::steady_clock::now().time_since_epoch()).count();
}

// Goertzel tone detector for one frequency, fed sample by sample (left channel).
struct Goertzel {
  double coeff = 0, s1 = 0, s2 = 0;
  std::uint64_t n = 0;
  void init(double freq) {
    const double w = 2 * kPi * freq / kRate;
    coeff = 2 * std::cos(w);
    s1 = s2 = 0;
    n = 0;
  }
  void feed(double x) {
    const double s = x + coeff * s1 - s2;
    s2 = s1;
    s1 = s;
    ++n;
  }
  double magnitude() const {
    if (!n) return 0;
    const double power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
    return std::sqrt(std::max(0.0, power)) / n; // ~ amplitude/2 for a pure tone
  }
};

std::atomic<hui::audio::StreamRing*> routed{nullptr};
std::atomic<bool> mixing{true};
std::atomic<std::uint64_t> mixed{0}, short_reads{0};
std::atomic<double> sum_sq{0}, peak{0};
Goertzel tone;
std::mutex tone_mu;

// Stand-in mixer: a grain of 256 frames every 5.33 ms from whatever ring is routed.
void mixer_thread() {
  float grain[256 * 2];
  auto next = std::chrono::steady_clock::now();
  while (mixing) {
    next += std::chrono::microseconds(5333);
    std::this_thread::sleep_until(next);
    hui::audio::StreamRing* ring = routed.load();
    if (!ring) continue;
    const std::size_t got = ring->read(grain, 256);
    if (got < 256) ++short_reads;
    mixed += got;
    double ss = 0, pk = 0;
    {
      std::lock_guard<std::mutex> lock(tone_mu);
      for (std::size_t i = 0; i < got; ++i) {
        const double x = grain[i * 2];
        ss += x * x;
        if (std::fabs(x) > pk) pk = std::fabs(x);
        tone.feed(x);
      }
    }
    double old = sum_sq.load();
    while (!sum_sq.compare_exchange_weak(old, old + ss)) {
    }
    double oldp = peak.load();
    while (pk > oldp && !peak.compare_exchange_weak(oldp, pk)) {
    }
  }
}

void present(video::Player& player, int ms, bool stop_at_end = true) {
  const std::int64_t end = now_us() + ms * 1000;
  auto next = std::chrono::steady_clock::now();
  while (now_us() < end) {
    next += std::chrono::microseconds(16667);
    std::this_thread::sleep_until(next);
    player.update(now_us(), 16667);
    if (stop_at_end && player.status().state == video::State::ended) break;
  }
}

const char* state_name(video::State s) {
  switch (s) {
    case video::State::loading: return "loading";
    case video::State::ready: return "ready";
    case video::State::buffering: return "buffering";
    case video::State::ended: return "ended";
    case video::State::failed: return "failed";
  }
  return "?";
}

double freq_from_name(const std::string& path) {
  // test-440hz-6s.mp3 -> 440
  const std::size_t dash = path.find_last_of("/\\");
  const std::string base = dash == std::string::npos ? path : path.substr(dash + 1);
  double freq = 0;
  if (std::sscanf(base.c_str(), "test-%lfhz", &freq) == 1) return freq;
  return 0;
}

int failures = 0;
void check(bool ok, const std::string& what) {
  std::printf("%s: %s\n", ok ? "ok" : "FAIL", what.c_str());
  if (!ok) ++failures;
}

int run_file(const std::string& path) {
  const double freq = freq_from_name(path);
  mixed = 0;
  short_reads = 0;
  sum_sq = 0;
  peak = 0;
  {
    std::lock_guard<std::mutex> lock(tone_mu);
    tone.init(freq);
  }
  std::vector<std::shared_ptr<void>> kept;
  video::Player player(path, {});
  present(player, 12000); // 6 s file + headroom; stops at ended
  const video::Status st = player.status();
  const std::uint64_t got = mixed.load();
  const double rms = got ? std::sqrt(sum_sq.load() / got) : 0;
  double mag = 0;
  {
    std::lock_guard<std::mutex> lock(tone_mu);
    mag = tone.magnitude();
  }
  const double expected = st.duration > 0 ? st.duration * kRate : 0;
  std::printf("file %s\n  state=%s audio_codec=%s video_codec=%s %dx%d duration=%.3f position=%.3f "
              "audio_clock=%d decoder=%s error='%s'\n  mixed=%llu expected~%.0f short_reads=%llu rms=%.4f "
              "peak=%.4f tone %.0f Hz magnitude=%.4f\n",
              path.c_str(), state_name(st.state), st.audio_codec.c_str(), st.video_codec.c_str(),
              st.width, st.height, st.duration, st.position, (int)st.audio_clock, st.decoder.c_str(),
              st.error.c_str(), (unsigned long long)got, expected,
              (unsigned long long)short_reads.load(), rms, peak.load(), freq, mag);
  check(st.state == video::State::ended, "plays to the end");
  check(st.audio_codec.size() > 0, "an audio codec is detected");
  check(st.video_codec.empty() && st.width == 0 && st.height == 0, "no video stream (audio-only file)");
  check(st.audio_clock, "audio is the clock (audio heard by the mixer)");
  check(expected > 0 && got >= expected * 0.90, "mixer consumed >=90% of the file's frames");
  check(rms > 0.01 && peak.load() > 0.05, "the samples reaching the mixer are not silence");
  // Goertzel magnitude for a pure tone is ~peak/2; require a clear fraction of peak.
  if (freq > 0) check(mag > 0.3 * peak.load(), "the file's tone is in the mixed audio");
  kept = player.detach_audio();
  routed = nullptr;
  return failures ? 1 : 0;
}

// ---- coexistence mode: real Mixer, video ring on slot 0 + a Sound clip ----
hui::audio::Mixer* g_mixer = nullptr;
std::atomic<bool> audio_running{true};
std::atomic<std::uint64_t> rendered{0};
struct Window {
  Goertzel music, clip;
  std::uint64_t frames = 0;
  double sum_sq = 0;
};
Window w_before, w_overlap, w_after;
std::mutex win_mu;

void audio_thread() {
  std::int16_t out[256 * 2];
  auto next = std::chrono::steady_clock::now();
  while (audio_running) {
    next += std::chrono::microseconds(5333);
    std::this_thread::sleep_until(next);
    g_mixer->render(out, 256);
    rendered += 256;
    const double t = rendered.load() / (double)kRate;
    Window* w = nullptr;
    if (t >= 0.5 && t < 1.5) w = &w_before;
    else if (t >= 2.2 && t < 2.7) w = &w_overlap;
    else if (t >= 3.0 && t < 4.0) w = &w_after;
    if (!w) continue;
    std::lock_guard<std::mutex> lock(win_mu);
    for (int i = 0; i < 256; ++i) {
      const double x = out[i * 2] / 32768.0;
      w->music.feed(x);
      w->clip.feed(x);
      w->sum_sq += x * x;
      ++w->frames;
    }
  }
}

int run_coexist(const std::string& path) {
  hui::audio::Mixer mixer;
  g_mixer = &mixer;
  w_before.music.init(440);
  w_before.clip.init(2000);
  w_overlap.music.init(440);
  w_overlap.clip.init(2000);
  w_after.music.init(440);
  w_after.clip.init(2000);
  std::thread audio(audio_thread);
  // 0.5 s 2000 Hz clip, the stand-in for a UI Sound.
  std::vector<float> clip_samples(static_cast<std::size_t>(kRate) / 2 * 2);
  for (std::size_t i = 0; i < clip_samples.size() / 2; ++i) {
    const double env = std::min(1.0, i / (0.005 * kRate)) * std::min(1.0, (clip_samples.size() / 2 - i) / (0.03 * kRate));
    const float v = static_cast<float>(0.5 * env * std::sin(2 * kPi * 2000 * i / kRate));
    clip_samples[i * 2] = v;
    clip_samples[i * 2 + 1] = v;
  }
  const hui::audio::Clip clip{clip_samples.data(), clip_samples.size() / 2};
  bool played = false;
  double pos_at_clip = -1, pos_after = -1;
  {
    video::Player player(path, {});
    const std::int64_t t0 = now_us();
    auto next = std::chrono::steady_clock::now();
    while (now_us() - t0 < 8000 * 1000) {
      next += std::chrono::microseconds(16667);
      std::this_thread::sleep_until(next);
      player.update(now_us(), 16667);
      const double elapsed = (now_us() - t0) / 1e6;
      if (!played && elapsed >= 2.0) {
        hui::audio::PlayParams params;
        params.gain = 0.8f;
        params.pan = 0;
        params.bus = hui::audio::Bus::ui;
        played = mixer.play_clip(&clip, params);
        pos_at_clip = player.status().position;
        std::printf("clip play_clip at t=%.2fs music-pos=%.2f returned=%d active_voices=%d\n", elapsed,
                    pos_at_clip, (int)played, mixer.active_voices());
      }
      if (elapsed >= 3.0 && pos_after < 0) pos_after = player.status().position;
      if (player.status().state == video::State::ended) break;
    }
    const video::Status st = player.status();
    std::printf("coexist %s: state=%s audio_codec=%s duration=%.3f position=%.3f audio_clock=%d "
                "underruns=%llu dropped_commands=%llu rendered=%llu\n",
                path.c_str(), state_name(st.state), st.audio_codec.c_str(), st.duration, st.position,
                (int)st.audio_clock, (unsigned long long)mixer.stream_underruns(),
                (unsigned long long)mixer.dropped_commands(), (unsigned long long)rendered.load());
    check(st.state == video::State::ended, "music plays to the end with a clip overlapping it");
    check(st.audio_clock, "audio stays the clock during coexistence");
    check(played, "Sound clip started while music was playing");
    check(pos_at_clip > 1.5 && pos_after > pos_at_clip + 0.5, "music position kept advancing across the clip");
  }
  audio_running = false;
  audio.join();
  g_mixer = nullptr;
  auto rms = [](const Window& w) { return w.frames ? std::sqrt(w.sum_sq / w.frames) : 0; };
  std::printf("windows rms: before=%.4f overlap=%.4f after=%.4f\n", rms(w_before), rms(w_overlap), rms(w_after));
  std::printf("music 440 Hz magnitude: before=%.4f overlap=%.4f after=%.4f\n", w_before.music.magnitude(),
              w_overlap.music.magnitude(), w_after.music.magnitude());
  std::printf("clip 2000 Hz magnitude: before=%.4f overlap=%.4f after=%.4f\n", w_before.clip.magnitude(),
              w_overlap.clip.magnitude(), w_after.clip.magnitude());
  check(w_before.music.magnitude() > 0.02, "music tone audible before the clip");
  check(w_overlap.music.magnitude() > 0.02, "music tone still audible under the clip (not ducked to silence)");
  check(w_overlap.clip.magnitude() > 0.05, "clip tone audible while music plays");
  check(w_overlap.clip.magnitude() > 5 * std::max(w_before.clip.magnitude(), 0.001),
        "clip tone is specific to the overlap window");
  check(w_after.music.magnitude() > 0.02, "music tone audible after the clip");
  check(mixer.stream_underruns() < 50, "few stream underruns while mixing");
  return failures ? 1 : 0;
}
} // namespace

namespace video_audio {
bool start() { return true; }
void route(hui::audio::StreamRing* ring) {
  if (g_mixer) {
    if (ring) g_mixer->swap_stream(0, ring);
    else g_mixer->swap_stream(0, nullptr);
  } else {
    routed = ring;
  }
}
void set_gain(float gain) {
  // The real host (sound_api.cpp) forwards this to mixer.set_stream_gain(slot 0);
  // without it the stream gain stays at its initial 0 and the music is silent.
  if (g_mixer) g_mixer->set_stream_gain(0, gain, 0.0f);
}
bool open_bitstream(iec61937::Codec, const void*) { return false; }
void close_bitstream(const void*) {}
void route_bitstream(BurstRing*) {}
void set_bitstream_muted(bool) {}
} // namespace video_audio

namespace host {
bool sink_edid(std::vector<std::uint8_t>&) { return false; }
} // namespace host

int main(int argc, char** argv) {
  if (argc < 2) {
    std::fprintf(stderr, "usage: %s [--coexist] <audio file>...\n", argv[0]);
    return 2;
  }
  std::thread mixer(mixer_thread);
  int rc = 0;
  if (std::strcmp(argv[1], "--coexist") == 0) {
    if (argc < 3) {
      std::fprintf(stderr, "usage: %s --coexist <audio file>\n", argv[0]);
      return 2;
    }
    mixing = false;
    mixer.join();
    rc = run_coexist(argv[2]);
  } else {
    for (int i = 1; i < argc; ++i) rc |= run_file(argv[i]);
    mixing = false;
    mixer.join();
  }
  std::printf("%s\n", failures ? "FAILED" : "PASS");
  return rc ? 1 : 0;
}
