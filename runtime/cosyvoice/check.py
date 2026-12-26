import json, os, sys, time
from pathlib import Path

ROOT = Path(sys.prefix).parent
SRC = ROOT / 'src'
MODEL = ROOT / 'models' / 'CosyVoice2-0.5B'
sys.path[:0] = [str(SRC), str(SRC / 'third_party' / 'Matcha-TTS')]


def load(device='cuda', fp16=False):
    if device == 'cpu':
        os.environ['CUDA_VISIBLE_DEVICES'] = '-1'
    import torch
    print(json.dumps(dict(python=sys.version, torch=torch.__version__, cuda=torch.cuda.is_available())), flush=True)
    if device == 'cuda' and not torch.cuda.is_available():
        raise RuntimeError('CUDA unavailable')
    from cosyvoice.cli.cosyvoice import CosyVoice2
    if not (MODEL / 'cosyvoice2.yaml').is_file():
        raise FileNotFoundError('Model not installed')
    # Supply local FSTs explicitly: wetext otherwise downloads every language.
    from functools import partial
    from wetext import Normalizer
    from cosyvoice.cli import frontend
    rules = ROOT / 'models' / 'wetext'
    for lang, attr in [('zh', 'ZhNormalizer'), ('en', 'EnNormalizer')]:
        tn = rules / lang / 'tn'
        setattr(frontend, attr, partial(Normalizer, lang=lang,
            tagger_path=str(tn / 'tagger.fst'), verbalizer_path=str(tn / 'verbalizer.fst')))
    start = time.perf_counter()
    model = CosyVoice2(str(MODEL), fp16=fp16 and device == 'cuda')
    if torch.cuda.is_available():
        torch.cuda.synchronize()
    print(json.dumps(dict(load_s=time.perf_counter()-start, sample_rate=model.sample_rate,
                          peak_bytes=torch.cuda.max_memory_allocated())), flush=True)
    return model


if __name__ == '__main__':
    load('cpu' if '--cpu' in sys.argv else 'cuda', '--fp16' in sys.argv)

