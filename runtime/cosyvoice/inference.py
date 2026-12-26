"""One job per process. All inputs are local files supplied by the host."""
import json, sys, time, wave
from pathlib import Path
from check import load


def infer(model, job, output):
    import torch, torchaudio
    import soundfile as sf
    start = time.perf_counter()
    audio, rate = sf.read(job['reference'], dtype='float32', always_2d=True)
    prompt = torch.from_numpy(audio.mean(axis=1)).unsqueeze(0)
    if not 0.1 <= prompt.size(1) / rate <= 30:
        raise ValueError('Reference should be 0.1 to 30 seconds')
    if rate != 16000:
        prompt = torchaudio.functional.resample(prompt, rate, 16000)
    chunks = [out['tts_speech'].detach().cpu().float().flatten() for out in
              model.inference_zero_shot(job['text'], job['transcript'], prompt, stream=False)]
    result = torch.cat(chunks)
    if not torch.isfinite(result).all() or result.abs().max() < 1e-5:
        raise ValueError('Empty or non-finite audio')
    pcm = (result.clamp(-1, 1) * 32767).round().short().numpy().tobytes()
    with wave.open(str(output), 'wb') as f:
        f.setparams((1, 2, model.sample_rate, 0, 'NONE', 'not compressed'))
        f.writeframes(pcm)
    print(json.dumps(dict(infer_s=time.perf_counter()-start, duration=result.numel()/model.sample_rate,
                          peak_bytes=torch.cuda.max_memory_allocated(), reserved=torch.cuda.max_memory_reserved())), flush=True)


if __name__ == '__main__':
    job_dir = Path(sys.argv[1]).resolve()
    request = json.loads((job_dir / 'job.json').read_text(encoding='utf-8-sig'))
    model = load(request.get('device', 'cuda'), request.get('fp16', False))
    infer(model, request, job_dir / 'output.wav')
