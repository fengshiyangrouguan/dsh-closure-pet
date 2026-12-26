"""Explicit opt-in tree termination smoke test; no model involved."""
import os
import subprocess
import sys
from pathlib import Path

import torch

# Keep one CUDA allocation live until the supervisor is cancelled.
allocation = torch.ones(1024 * 1024, device='cuda' if torch.cuda.is_available() else 'cpu')
child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(120)'])
Path(sys.argv[1], 'pids.txt').write_text(f'{os.getpid()} {child.pid}')
child.wait()
