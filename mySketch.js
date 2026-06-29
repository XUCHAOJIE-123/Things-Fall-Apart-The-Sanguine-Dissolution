/**
 * Things Fall Apart: The Sanguine Dissolution (Vivid Sanguine)
 * Speed: 0.5x (Half Speed) + Impact Points
 */

let rainShader; // シェーダーオブジェクトを格納する変数
let mic; // マイク入力を扱うオブジェクトを格納する変数
let currentRainCount = 1; // 現在の雨の描画数を管理する変数（初期値は1）
let stressLevel = 0; // ノイズや色の変化に影響する「ストレスレベル」の変数（初期値は0）

// =============================================================
// 時間・アニメーション速度に関するパラメーター（JavaScript側）
// =============================================================
const TIME_DIVISOR = 2000.0; // 時間（ミリ秒）を割るスケール。値が大きいほど全体の進行が遅くなります（現在は2000.0 = 0.5倍速）
const RAIN_DECREASE_SPEED = 0.0075; // 音量が下がったときに、現在の雨の数を目標値に近づける補間速度
const STRESS_INCREASE_SPEED = 0.1; // 音量が上がったときに、ストレスレベルを目標値に近づける補間速度
const STRESS_DECREASE_SPEED = 0.015; // 音量が下がったときに、ストレスレベルを目標値に近づける補間速度
// =============================================================

function setup() {
  createCanvas(windowWidth, windowHeight, WEBGL); // 画面全体にWEBGLモードでキャンバスを作成
  pixelDensity(1); // ピクセル密度を1に固定（パフォーマンス向上のため）
  noStroke(); // 描画時の線（アウトライン）を無効化
  
  mic = new p5.AudioIn(); // 新しいマイク入力オブジェクトを作成
  mic.start(); // マイクからの音声入力を開始
  
  rainShader = createShader(vs, fs); // 頂点シェーダーとフラグメントシェーダーからシェーダープログラムを生成
}

function draw() {
  shader(rainShader); // 作成したシェーダーを現在の描画に適用
  
  let vol = mic.getLevel(); // マイクから現在の音量（振幅）を取得
  let targetCount = map(vol, 0, 0.4, 1, 400, true); // 音量に基づいて、描画する雨の目標数を1から400の間でマッピング
  
  if (targetCount > currentRainCount) {
    currentRainCount = targetCount; // 音量が急に上がった場合は、即座に雨の数を増やす
  } else {
    currentRainCount = lerp(currentRainCount, targetCount, RAIN_DECREASE_SPEED); // 補間速度パラメータに基づき、緩やかに雨の数を減らす
  }

  let targetStress = map(vol, 0, 0.3, 0, 1.0, true); // 音量に基づいて、目標ストレスレベルを0から1.0の間でマッピング
  if (targetStress > stressLevel) {
    stressLevel = lerp(stressLevel, targetStress, STRESS_INCREASE_SPEED); // 補間速度パラメータに基づき、比較的早くストレスレベルを上げる
  } else {
    stressLevel = lerp(stressLevel, targetStress, STRESS_DECREASE_SPEED); // 補間速度パラメータに基づき、ゆっくりとストレスレベルを下げる
  }

  rainShader.setUniform('u_time', millis() / TIME_DIVISOR); // 設定されたTIME_DIVISORで経過時間を割ってシェーダーに送る
  rainShader.setUniform('u_resolution', [width, height]); // キャンバスの解像度（幅と高さ）をシェーダーに送る
  rainShader.setUniform('u_rainCount', currentRainCount); // 現在の雨の数をシェーダーに送る
  rainShader.setUniform('u_stress', stressLevel); // 現在のストレスレベルをシェーダーに送る
  
  quad(-1, -1, 1, -1, 1, 1, -1, 1); // 画面全体を覆う四角形（平面）を描画し、そこにシェーダーを投影する
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight); // ウィンドウサイズが変更されたらキャンバスをリサイズする
}

const vs = `
  precision highp float; // 浮動小数点の精度を「高精度」に設定
  attribute vec3 aPosition; // 頂点データから渡される位置ベクトル
  varying vec2 vPos; // フラグメントシェーダーに渡すための位置座標変数
  void main() {
    vPos = aPosition.xy; // 頂点位置のX, Y座標をそのままvarying変数に代入
    gl_Position = vec4(aPosition, 1.0); // 描画する頂点の最終的な位置を出力
  }
`;

const fs = `
  precision highp float; // 浮動小数点の精度を「高精度」に設定
  varying vec2 vPos; // 頂点シェーダーから渡された位置座標
  uniform float u_time; // JavaScript側から渡された時間情報
  uniform vec2 u_resolution; // JavaScript側から渡された画面の解像度
  uniform float u_rainCount; // JavaScript側から渡された現在の雨の描画数
  uniform float u_stress; // JavaScript側から渡されたストレスレベル

  // =============================================================
  // 時間・アニメーション速度に関するパラメーター（シェーダー側）
  // =============================================================
  const float HORIZON_WAVE_SPEED = 2.0; // 地平線がサイン波で上下に揺れる速度の倍率
  const float RAIN_BASE_SPEED = 0.4; // 雨が落下する基本速度
  const float RAIN_SPEED_VARIATION = 0.2; // 雨の落下速度に加わるランダムなゆらぎ幅
  const float RAIN_IMPACT_THRESHOLD = 0.15; // 1サイクルのうち、空中を落下する時間に割り当てる比率（残りは波紋）
  const float RIPPLE_SPREAD_SPEED = 35.0; // 波紋が中心から外側へ伝播して広がる速度
  const float SHATTER_TIME_SPEED = 1.0; // ストレス時に波面を狂わせるノイズの時間変化速度
  // =============================================================

  // 与えられた数値から疑似ランダムな値を生成するハッシュ関数
  float hash(float n) {
    return fract(sin(n) * 43758.5453123); // 三角関数の小数部分を用いてランダム値を算出
  }

  // 二次元座標から疑似ランダムな値を生成するノイズ関数
  float noise(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); // 内積と三角関数を組み合わせたノイズ生成
  }

  void main() {
    // ストレスレベルに応じた、カメラの手ぶれ（画面の揺れ）を計算
    vec2 shake = vec2(hash(u_time), hash(u_time + 1.0)) * 0.01 * u_stress;
    vec2 st = vPos + shake; // 描画座標に手ぶれ成分を加算
    float aspect = u_resolution.x / u_resolution.y; // 画面のアスペクト比を計算

    // 地平線の高さを計算（ストレスレベルに応じて上下に少し揺れる）
    float horizon = 0.2 + (sin(u_time * HORIZON_WAVE_SPEED) * 0.02 * u_stress);
    float cameraHeight = 0.5; // カメラの仮想的な高さ
    float tilt = 0.22 - (u_stress * 0.05); // 水面のパースペクティブを表現するための傾き

    bool isWater = st.y <= horizon; // 現在の描画座標が地平線より下（水面）にあるかどうかの判定
    float z = cameraHeight / (horizon - st.y + 0.0001); // 疑似的な3D of depth（Z座標）を計算
    vec2 worldUV = vec2(st.x * z * aspect, z); // 3D空間上の水面座標（ワールド座標）に変換

    float colorShift = 0.02 * u_stress / z; // ストレスレベルと奥行きに応じた、色収差（RGBのズレ）の量
    
    vec3 ripplesRGB = vec3(0.0); // 水面の波紋カラーを蓄積する変数（初期値は黒）
    float fallingRain = 0.0; // 落下する雨の輝度を蓄積する変数（初期値は0）

    // ループ処理：最大400個の雨滴をシミュレート
    for (int i = 0; i < 400; i++) {
      float id = float(i); // ループインデックスをfloat型に変換
      if (id > u_rainCount) break; // 現在の雨の制限数を超えたらループを抜ける

      // 雨滴ごとのランダムなパラメータを生成
      float h1 = hash(id * 123.45);
      float h2 = hash(id * 678.90);
      float h3 = hash(id * 345.67);
      
      // 雨の降る位置をランダムに決定
      float ry = h1 * (horizon - (-1.0)) + (-1.0); // 地平線より下のランダムなY座標（着弾点）
      float rx = (h2 - 0.5) * 2.5; // ランダムなX座標
      float dropZ = cameraHeight / (horizon - ry); // 落下地点における奥行き（Z座標）
      vec2 dropPos = vec2(rx * dropZ * aspect, dropZ); // 落下地点のワールド座標
      
      // 雨滴ごとの落下・アニメーション速度をランダムに設定
      float speed = RAIN_BASE_SPEED + h3 * RAIN_SPEED_VARIATION;
      float rawTime = u_time * speed + h1; // 累積時間（fractをかける前の生の時間）
      float t = fract(rawTime); // 時間経過に応じた0.0から1.0の周期的な進捗

      // 【冒頭バグ規制】最初に「上空からの落下プロセス」を経ていない雨（初期状態でいきなり波紋状態から始まってしまう雨）を描画対象外にする
      bool isReady = (h1 < RAIN_IMPACT_THRESHOLD) || (rawTime >= 1.0 + RAIN_IMPACT_THRESHOLD);

      // --- 【規制】雨が空中を落下するフェーズ（水面に落ちるまで） ---
      if (t < RAIN_IMPACT_THRESHOLD) {
        float fallT = t / RAIN_IMPACT_THRESHOLD; // 落下完了に向けた進捗率（0.0 から 1.0）
        float rainY = mix(1.8, ry, fallT); // 先端のY座標（上空 1.8 から着弾点 ry へ移動）
        
        float streak = smoothstep(0.001, 0.0, abs(st.x - rx)); // X方向の雨の細い筋を計算（幅）
        
        // 【接地規制】雨の先端（rainY）より下（水面側）には絶対に描画せず、先端から上空に向けてのみ尾を引く
        float yDist = st.y - rainY; // 雨の先端からの上方向（空側）への距離
        float yFade = smoothstep(0.15, 0.0, yDist) * smoothstep(0.0, 0.01, yDist); // 先端より下は0、上方向へは長さ0.15で滑らかにフェード
        streak *= yFade; // 計算した縦方向の減衰を適用
        
        if(noise(st * 100.0) > 1.0 - u_stress * 0.4) streak = 0.0; // ストレスレベルに応じたノイズによるかすれ
        fallingRain += streak * (1.2 / dropZ); // 奥行きに応じた太さで落下輝度を蓄積
      } 
      // --- 【規制】雨が水面に落ちた（着弾した）瞬間のフェーズ ---
      else {
        // isReadyが真（＝一巡以上の落下をすでに体験済み）のときのみ、水面の描画処理を実行する
        if (isWater && isReady) {
          vec2 diff = worldUV - dropPos; // 描画ピクセルと波紋中心の距離ベクトル
          float d = sqrt(pow(diff.x, 2.0) + pow(diff.y / tilt, 2.0)); // 楕円を考慮した距離

          float rippleT = (t - RAIN_IMPACT_THRESHOLD) / (1.0 - RAIN_IMPACT_THRESHOLD); // 波紋の広がり進捗（0.0 から 1.0）

          // --- 着弾点のドット表示（接地した瞬間に同時表示され、フェードアウトして消える） ---
          float centerDot = smoothstep(0.03, 0.0, d); // ドットサイズは元のコードのまま 0.03 固定
          float dotFade = smoothstep(0.3, 0.0, rippleT); // 波紋が30%広がるまでに完全消滅するフェード（最初は1.0）
          ripplesRGB += centerDot * dotFade * 2.0; // ドットの輝度を波紋カラーに蓄積
          
          // --- 水紋（波紋）の表示（接地した瞬間に同時発生し、外側へ広がり始める） ---
          float shatter = noise(worldUV * 10.0 + u_time * SHATTER_TIME_SPEED) * u_stress * d * 0.6; // ストレスによる波面の歪み
          float ringFreq = 30.0 + h3 * 50.0; // 波紋の細かさ
          
          // 各色チャンネルの波面を計算（色収差を伴う）
          float wR = sin((d + colorShift + shatter) * ringFreq - rippleT * RIPPLE_SPREAD_SPEED);
          float wG = sin((d + shatter) * ringFreq - rippleT * RIPPLE_SPREAD_SPEED);
          float wB = sin((d - colorShift + shatter) * ringFreq - rippleT * RIPPLE_SPREAD_SPEED);
          
          vec3 waves = pow(max(vec3(0.0), vec3(wR, wG, wB)), vec3(40.0)); // 波のシャープ化
          
          // 波紋をリング状にするマスク
          float mask = smoothstep(0.0, 0.1, rippleT) * 
                       smoothstep(rippleT, rippleT - 0.05, d) * 
                       smoothstep(rippleT - 0.5, rippleT - 0.5 + 0.1, d);
          
          float fade = pow(1.0 - rippleT, 2.0); // 後半ほど薄くするフェードアウト
          ripplesRGB += waves * mask * fade * smoothstep(55.0, 0.0, dropZ); // 最終波紋の輝度を波紋カラーに蓄積
        }
      }
    }

    vec3 skyBase = mix(vec3(0.02, 0.03, 0.05), vec3(0.2, 0.0, 0.0), u_stress);
    vec3 waterNear = mix(vec3(0.05, 0.1, 0.2), vec3(0.5, 0.02, 0.02), u_stress);
    vec3 waterFar = mix(vec3(0.01, 0.02, 0.04), vec3(0.1, 0.0, 0.0), u_stress);
    vec3 baseCol = isWater ? mix(waterNear, waterFar, smoothstep(-1.0, horizon, st.y)) : skyBase;

    vec3 rippleTarget = mix(vec3(0.5, 0.8, 1.0), vec3(2.5, 0.1, 0.0), u_stress);
    vec3 finalRippleCol = rippleTarget;
    
    vec3 finalRainCol = mix(vec3(0.8, 0.9, 1.0), vec3(3.0, 0.2, 0.1), u_stress);

    // 点（ripplesRGBに含まれる）と波紋に同じ色を適用
    vec3 finalColor = baseCol + ripplesRGB * finalRippleCol * 2.0 + fallingRain * finalRainCol * 2.5;

    if (isWater) {
      float fog = smoothstep(0.0, 0.25, horizon - st.y);
      finalColor = mix(skyBase, finalColor, fog);
    }

    finalColor += vec3(0.1, 0.0, 0.0) * u_stress;

    gl_FragColor = vec4(finalColor, 1.0);
  }
`;