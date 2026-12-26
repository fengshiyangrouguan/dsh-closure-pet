$ErrorActionPreference='Stop'
$root='D:\ClosureVoice\closure-voice-engine'
$prefix="$root\env"
$cache="$root\cache"
$conda=(Get-Command conda.exe).Source
foreach($k in 'CONDA_PKGS_DIRS','PIP_CACHE_DIR','MODELSCOPE_CACHE','HF_HOME','TORCH_HOME','TEMP','TMP','TMPDIR','CUDA_CACHE_PATH','XDG_CACHE_HOME','PYTHONPYCACHEPREFIX','NUMBA_CACHE_DIR','MPLCONFIGDIR','NPM_CONFIG_CACHE'){
  $dir="$cache\$k"
  [IO.Directory]::CreateDirectory($dir) | Out-Null
  [Environment]::SetEnvironmentVariable($k,$dir,'Process')
}
$env:PYTHONNOUSERSITE='1'
$env:PYTHONUTF8='1'
$env:PYTHONIOENCODING='utf-8'
function RunCV { & $conda run --no-capture-output -p $prefix @args; if($LASTEXITCODE){throw "conda run failed: $LASTEXITCODE"} }
$env:HF_HUB_OFFLINE='1'
$env:TRANSFORMERS_OFFLINE='1'
$env:OMP_NUM_THREADS='4'
