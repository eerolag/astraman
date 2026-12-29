// SPDX-License-Identifier: AGPL-3.0-or-later
// One utterance per worker. Only bounded plain UTF-8 input and PCM leave the module.
#include <emscripten/emscripten.h>
#include <espeak-ng/speak_lib.h>
#include <string.h>

static char input[2048];
static short pcm[22050 * 90];
static size_t used;

static int collect(short *samples, int size, espeak_EVENT *events) {
  if (!samples || size <= 0) return 0;
  if ((size_t)size > sizeof(pcm) / sizeof(*pcm) - used) return 1;
  memcpy(pcm + used, samples, size * sizeof(*samples));
  used += size;
  return 0;
}

EMSCRIPTEN_KEEPALIVE char *text_buffer(void) { return input; }
EMSCRIPTEN_KEEPALIVE short *sample_buffer(void) { return pcm; }

EMSCRIPTEN_KEEPALIVE int speak(int finnish) {
  if (espeak_Initialize(AUDIO_OUTPUT_SYNCHRONOUS, 0, "/synth",
                        espeakINITIALIZE_DONT_EXIT) != 22050) return -1;
  espeak_SetSynthCallback(collect);
  if (espeak_SetVoiceByName(finnish ? "fi" : "en-us") != EE_OK) return -2;
  espeak_SetParameter(espeakRATE, 172, 0);
  used = 0;
  int status = espeak_Synth(input, strlen(input) + 1, 0, POS_CHARACTER, 0,
                            espeakCHARS_UTF8 | espeakENDPAUSE, NULL, NULL);
  return status == EE_OK ? (int)used : -3;
}
