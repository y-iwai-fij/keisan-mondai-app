"""英文を、Kokoro が学んだ形の音の記号（misaki の米国英語）にする。

espeak の記号をそのまま渡すと、boy が「バイ」になるなど音が崩れる。
置き換えの表は misaki 0.9.4（Apache 2.0）の espeak.py の EspeakFallback と同じ。
"""
import re
import threading

import espeakng_loader
from phonemizer.backend import EspeakBackend
from phonemizer.backend.espeak.wrapper import EspeakWrapper

# ^ は espeak が「1つの音」に付けるつなぎ。別々に並んだ母音とは区別される
E2M = sorted({
    "ʔˌn\u0329": "ʔn", "ʔn\u0329": "ʔn",
    "a^ɪ": "I", "a^ʊ": "W",
    "d^ʒ": "ʤ",
    "e^ɪ": "A", "e": "A",
    "t^ʃ": "ʧ",
    "ɔ^ɪ": "Y",
    "ə^l": "ᵊl",
    "ʲo": "jo", "ʲə": "jə", "ʲ": "",
    "ɚ": "əɹ",
    "r": "ɹ",
    "x": "k", "ç": "k",
    "ɐ": "ə",
    "ɬ": "l",
    "\u0303": "",
}.items(), key=lambda kv: -len(kv[0]))

UNSTRESSED_I = re.compile(r'(?<![^\s"“(])I(?![^\s.,!?;:"”)]*[ˈˌ])')
TEEN = re.compile("(?<![^\\s.,!?;:\"“(])(?:θˈɜɹ|fˈɔɹ|fˈɪf|sˈɪks|sˈɛvən|ˈA|nˈIn)tin")
# espeak の読みそのものが違う語。語（音の記号のかたまり）ごとに、misaki の辞書か地名・人名の読みに替える
FIXED = {
    "sˈɪsəɹz": "sˈɪzəɹz",        # scissors（ss は z の音）
    "hˈʌsbənd": "hˈʌzbənd",      # husband（s は z の音）
    "hˈændsʌm": "hˈænsəm",       # handsome（d は読まない）
    "kˈæfA": "kæfˈA",            # cafe（後ろが強い）
    "lOkˈATᵻd": "lˈOkˌATᵻd",     # located（前が強い）
    "nˈɛsᵻsəɹi": "nˈɛsəsˌɛɹi",   # necessary
    "sˈɛɹᵻməni": "sˈɛɹəmˌOni",   # ceremony
    "Wəɹz": "ˈWəɹz",             # ours（強勢が無いと消える）
    "həz": "hæz",                # has（弱いと She has が She is に聞こえる）
    "həm": "hmm",                # Hmm（him に聞こえる）
    "hˈækOn": "hɑkˈOnA",         # Hakone（「ハコーン」になる）
    "kIˈOTO": "kiˈOTO",          # Kyoto（「カイオト」になる）
    "ɑsˈɑkə": "Osˈɑkə",          # Osaka
    "ˌɑkɪnˈɑwə": "ˌOkɪnˈɑwə",    # Okinawa
    "næɡˈɑnO": "nɑɡˈɑnO",        # Nagano
    "sæpˈɔɹO": "səpˈɔɹO",        # Sapporo
    "sˈæki": "sˈɑki",            # Saki
    "ˈɛməɹ": "ˈɛmə",             # Emma（r で始まる語の前で r が付く）
}


def fix(m):
    """FIXED の語を替える（後ろに 's や複数の s が付いた形も）。"""
    w = m[0]
    if w in FIXED:
        return FIXED[w]
    return FIXED[w[:-1]] + w[-1] if w[:-1] in FIXED and w[-1] in "sz" else w


_backend = None
_lock = threading.Lock()  # espeak は同時に呼ぶと壊れる


def convert(ps):
    """espeak の記号（つなぎ ^ 付き）を misaki の形にする。"""
    for old, new in E2M:
        ps = ps.replace(old, new)
    ps = re.sub("(\\S)\u0329", "ᵊ\\1", ps).replace("\u0329", "")
    for old, new in (("o^ʊ", "O"), ("ɜːɹ", "ɜɹ"), ("ɜː", "ɜɹ"), ("ɪə", "iə"), ("ː", ""), ("o", "ɔ"),
                     ("ɾ", "T"), ("ʔ", "t"), ("^", "")):
        ps = ps.replace(old, new)
    ps = ps.replace("ɹɹ", "ɹ")  # əɹ の後に ɹ が続くと重なる
    # 代名詞の I（I'm・I'll なども）は espeak が弱く読み、音がほとんど消えるので、misaki の辞書と同じく弱い強勢を付ける
    # 13〜19 は後ろの teen を強く（espeak は前を強くして fifty のように聞こえる）。misaki の辞書と同じ形
    ps = TEEN.sub(lambda m: m[0].replace("ˈ", "ˌ")[:-3] + "tˈin", ps)
    ps = UNSTRESSED_I.sub("ˌI", ps)
    return re.sub(r"[^\s.,!?;:\"“”()]+", fix, ps)


def phonemize(text, vocab=None):
    """vocab（モデルが知っている記号）を渡すと、知らない記号が残ったら止める。"""
    global _backend
    with _lock:
        if _backend is None:
            EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
            EspeakWrapper.set_library(espeakng_loader.get_library_path())
            _backend = EspeakBackend(language="en-us", preserve_punctuation=True, with_stress=True, tie="^")
        raw = _backend.phonemize([text.strip()])[0]
    ps = convert(raw).strip()
    if vocab is not None:
        unknown = sorted({c for c in ps if c not in vocab})
        if unknown:
            raise ValueError(f"モデルに無い記号 {unknown}: {text} → {ps}")
    return ps
