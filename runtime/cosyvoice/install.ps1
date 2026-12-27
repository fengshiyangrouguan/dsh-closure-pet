param([Parameter(Mandatory)][ValidateSet('environment','source','dependencies','model','verify')]$Stage)
. "$PSScriptRoot\paths.ps1"
$src="$root\src"
$rev='8555549e882236e6541748b1042d95693caa82ba'
$wetext="$root\models\wetext"
$rulesRev='887eec2274a4502b9252185d0e6ee4614687c475'
function AssertCommit($dir,$expected) {
  $actual=(RunCV git -C $dir rev-parse HEAD | Select-Object -Last 1).Trim()
  if ($actual -ne $expected) {throw "Source revision mismatch: $dir"}
}
switch ($Stage) {
 'environment' {
  if (!(Test-Path "$prefix\conda-meta\history")) {
   & $conda create -p $prefix python=3.10 -y --override-channels -c https://repo.anaconda.com/pkgs/main
   if ($LASTEXITCODE) { throw 'Conda create failed' }
  }
  RunCV python -V
 }
 'source' {
  if (!(Test-Path "$src\.git")) { RunCV git clone -b v2.0 --depth 1 https://github.com/FunAudioLLM/CosyVoice.git $src }
  AssertCommit $src $rev
  RunCV git -C $src submodule update --init --recursive
  AssertCommit "$src\third_party\Matcha-TTS" 'dd9105b34bf2be2230f4aa1e4769fb586a3c824e'
 }
 'dependencies' {
  RunCV python -m pip install setuptools==80.10.2 wheel==0.48.0
  RunCV python -m pip install --no-deps --index-url https://download.pytorch.org/whl/cu121 torch==2.3.1+cu121 torchaudio==2.3.1+cu121
  RunCV python -m pip install --no-build-isolation -r "$PSScriptRoot\requirements.txt"
  RunCV python -m pip check
 }
 'model' {
  RunCV python "$PSScriptRoot\download.py"
  if (!(Test-Path "$wetext\.git")) {
    $env:GIT_LFS_SKIP_SMUDGE='1'
    RunCV git clone --no-checkout https://www.modelscope.cn/pengzhendong/wetext.git $wetext
    RunCV git -C $wetext checkout --detach $rulesRev
  }
  AssertCommit $wetext $rulesRev
  RunCV git -C $wetext lfs pull '--include=zh/tn/*,en/tn/*'
 }
 'verify' { RunCV python "$PSScriptRoot\check.py" --fp16 }
}
Set-Content "$cache\$Stage.ok" $rev
