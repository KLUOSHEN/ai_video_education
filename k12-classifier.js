"use strict";

/**
 * 栈知映 · K12 少儿语数英智能学科与学段识别器（零外部依赖）
 * - 第一级：高精度中英文规则与词典打分（0ms 响应）
 * - 第二级：低置信度/跨学科模糊问题可选调用 DeepSeek LLM 消歧，失败自动回退规则结果
 */

const MOTION_SCHEMA = require("./motion-schema");

const SUBJECT_CONFIG = {
  chinese: {
    subject: "chinese",
    label: "语文",
    icon: "📖",
    defaultStyle: "gufeng",
    defaultVoice: "zh-CN-XiaoxiaoNeural",
    mascot: "小书童·墨墨",
  },
  math: {
    subject: "math",
    label: "数学",
    icon: "🔢",
    defaultStyle: "rpg",
    defaultVoice: "zh-CN-YunxiNeural",
    mascot: "小勇者·算算",
  },
  english: {
    subject: "english",
    label: "英语",
    icon: "🔤",
    defaultStyle: "clay",
    defaultVoice: "zh-CN-XiaoxiaoNeural",
    mascot: "黏土熊·Bubu",
  },
};

const GRADE_LABELS = {
  kindergarten: "幼儿园 (3-6岁)",
  primary: "小学 (6-12岁)",
};

const GRADE_KINDERGARTEN_RE =
  /幼儿园|小班|中班|大班|中大班|3-6岁|3～6岁|学前|启蒙|咏鹅|小蝌蚪|凑十|数数|认颜色|颜色歌|儿歌|字母歌|10以内/;

function pickRecommendedStyle(subject, query) {
  const q = String(query || "");
  if (subject === "math") {
    if (/分|水果|西瓜|苹果|鸡兔|小鸡|小兔|恐龙|动物|农场|棵树|植树/.test(q)) return "farm";
    if (/分数|小数|几何|图形|三角形|长方形|正方形|圆形|面积|周长|角度|对称|比大小/.test(q)) return "isotype";
    return SUBJECT_CONFIG.math.defaultStyle;
  }
  if (subject === "chinese") {
    if (/汉字|生字|写字|笔顺|偏旁|部首|拼音|声母|韵母|田字格|组词|多音字/.test(q)) return "ink-paper";
    if (/故事|神话|敦煌|寓言|童话|绘本/.test(q)) return "dunhuang";
    return SUBJECT_CONFIG.chinese.defaultStyle;
  }
  if (subject === "english") {
    if (/对话|自我介绍|句型|怎么说|there\s*be|hello|how\s+are/i.test(q)) return "variety";
    return SUBJECT_CONFIG.english.defaultStyle;
  }
  return "gufeng";
}

function classifyK12ByRules(query, profileGrade = "") {
  const q = String(query || "").trim();
  const scores = { chinese: 0, math: 0, english: 0 };
  const reasons = { chinese: [], math: [], english: [] };

  // Strip common single-letter math variables / metric units before testing English words
  const qForEnglish = q
    .replace(/\b\d+(?:\.\d+)?\s*(?:cm|mm|dm|km|kg|ml|g|m|l|s|h|min|m2|m3)\b/gi, " ")
    .replace(/\b[xyzabcn]\s*(?:[+\-×÷*/=<>]|\b)/gi, " ");

  // ── English signals ──
  if (/(?:英语|英文|自然拼读|拼读|音标|单词|英文句型|英语语法|英文翻译|英文怎么说|字母歌|phonics)/i.test(q)) {
    scores.english += 5;
    reasons.english.push("英语关键词");
  }
  if (/(?:怎么读|如何拼|用英语|用英文|什么意思.*[A-Za-z]{2,}|there\s+be)/i.test(q)) {
    scores.english += 4;
    reasons.english.push("英语拼读与表达");
  }
  const enWords = qForEnglish.match(/[A-Za-z]{2,}(?:-[A-Za-z]+)*/g) || [];
  const filteredEn = enWords.filter((w) => !/^(mp4|ai|k12|vs|ok)$/i.test(w));
  if (filteredEn.length >= 2) {
    scores.english += 5;
    reasons.english.push("包含英文词汇");
  } else if (filteredEn.length === 1) {
    scores.english += 3;
    reasons.english.push("包含英文词");
  }
  if (/\b(?:apple|banana|cat|dog|rainbow|hello|colour|color|animal|fruit|magic\s+fruits)\b/i.test(q)) {
    scores.english += 3;
    reasons.english.push("少儿英语主题词");
  }

  // ── Math signals ──
  if (
    /\d+(?:\.\d+)?\s*(?:cm|mm|dm|km|kg|ml|g|m|l|个|只|条|元|块|支|米|厘米)?\s*[+\-×÷*/=<>]\s*\d+/.test(q) ||
    /\d+\s*(?:加|减|乘|除|等于|除以|乘以)\s*\d+/.test(q)
  ) {
    scores.math += 6;
    reasons.math.push("包含算式运算");
  }
  if (/(?:数学|计算|口算|速算|竖式|加减|乘除|乘法|除法|加法|减法|分数|小数|百分数|方程|应用题|奥数|鸡兔同笼|鸡兔|植树问题|植树|行程问题|相遇|追及|平均数|平均分|凑十|破十|九九乘法|倍数|因数|质数|合数|几何|图形|三角形|长方形|正方形|圆形|平行四边形|梯形|周长|面积|体积|角度|内角和|对称|数轴|时钟|钟表|人民币|找规律|比大小|奇偶|余数)/.test(q)) {
    scores.math += 5;
    reasons.math.push("数学概念/题型");
  }
  if (/(?:恐龙.*分|西瓜.*分|\d+(?:\.\d+)?\s*(?:cm|mm|dm|km|kg|ml|个|只|条|元|米|克|厘米|千克|块|颗|支|头|腿).*(?:一共|还剩|平均|多少|几|秒算))/.test(q)) {
    scores.math += 4;
    reasons.math.push("少儿数量应用");
  }

  // ── Chinese signals ──
  if (/(?:语文|古诗|唐诗|宋词|诗句|诗词|诗意|背诵|朗诵|成语|寓言|典故|汉字|生字|写字|笔顺|偏旁|部首|拼音|声母|韵母|整体认读|组词|造句|近义词|反义词|多音字|修辞|比喻|拟人|排比|夸张|标点|阅读理解|作文|看图写话|日记|田字格)/.test(q)) {
    scores.chinese += 5;
    reasons.chinese.push("语文读写/古诗");
  }
  if (/(?:李白|杜甫|白居易|苏轼|孟浩然|骆宾王|王维|静夜思|咏鹅|春晓|悯农|登鹳雀楼|孔融|草船借箭|守株待兔|司马光|小蝌蚪|龟兔赛跑|乌鸦喝水|狐假虎威|亡羊补牢|刻舟求剑|神笔马良|成语故事)/.test(q)) {
    scores.chinese += 5;
    reasons.chinese.push("经典诗文与典故");
  }
  if (/(?:故事|神话|童话|为什么|道理|含义)/.test(q) && scores.math === 0 && scores.english === 0) {
    scores.chinese += 2;
    reasons.chinese.push("启蒙故事与阅读理解");
  }

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [topSub, topScore] = ranked[0];
  const [, secondScore] = ranked[1];
  const lead = topScore - secondScore;

  const subject = topScore > 0 ? topSub : "chinese";
  let confidence = "low";
  if (topScore >= 4 && lead >= 2) confidence = "high";
  else if (topScore >= 2 && lead >= 1) confidence = "medium";

  const grade = GRADE_KINDERGARTEN_RE.test(`${profileGrade || ""} ${q}`) ? "kindergarten" : "primary";
  const cfg = SUBJECT_CONFIG[subject] || SUBJECT_CONFIG.chinese;
  const recommendedStyle = pickRecommendedStyle(subject, q);
  const reason = reasons[subject].length
    ? reasons[subject].slice(0, 2).join("、")
    : topScore === 0
      ? "默认人文绘本启蒙归类"
      : `${cfg.label}启蒙主题`;

  return {
    subject,
    subjectLabel: cfg.label,
    subjectIcon: cfg.icon,
    grade,
    gradeLabel: GRADE_LABELS[grade],
    recommendedStyle,
    recommendedVoice: cfg.defaultVoice,
    mascotName: cfg.mascot,
    reason,
    confidence,
    scores,
    source: "rules",
  };
}

function parseJsonObjectSafe(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  const cleaned = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

async function classifyK12Smart(query, opts = {}) {
  const q = String(query || "").trim();
  const ruleRes = classifyK12ByRules(q, opts.profileGrade || "");
  if (!q || ruleRes.confidence === "high" || opts.useLlm === false || typeof opts.callDeepSeek !== "function") {
    return ruleRes;
  }

  try {
    const sys = [
      "你是少儿教育平台的学科路由分类器（服务 3-12 岁幼儿园及小学）。",
      "请判断用户问题最适合归入哪一学科和学段，仅输出严格 JSON：",
      '{"subject":"chinese|math|english","grade":"kindergarten|primary","recommendedStyle":"画风id","reason":"12字以内判断理由"}',
      "画风可选：",
      "- chinese: gufeng / ink-paper / qinghua / dunhuang / scroll",
      "- math: pixel / farm / rpg / cards / isotype",
      "- english: clay / variety / journal / memphis / sketch",
    ].join("\n");
    const userMsg = `学生学段提示：${opts.profileGrade || "未指定"}\n问题：${q}`;
    const raw = await opts.callDeepSeek([
      { role: "system", content: sys },
      { role: "user", content: userMsg },
    ]);
    const parsed = parseJsonObjectSafe(raw);
    if (!parsed || !MOTION_SCHEMA.K12_SUBJECTS.includes(parsed.subject)) {
      return ruleRes;
    }
    const subject = parsed.subject;
    const cfg = SUBJECT_CONFIG[subject];
    const grade = MOTION_SCHEMA.K12_GRADES.includes(parsed.grade) ? parsed.grade : ruleRes.grade;
    const pool = MOTION_SCHEMA.SUBJECT_STYLES[subject] || [];
    const recommendedStyle = pool.includes(parsed.recommendedStyle)
      ? parsed.recommendedStyle
      : pickRecommendedStyle(subject, q);
    const reason = String(parsed.reason || "").trim().slice(0, 28) || ruleRes.reason;

    return {
      subject,
      subjectLabel: cfg.label,
      subjectIcon: cfg.icon,
      grade,
      gradeLabel: GRADE_LABELS[grade],
      recommendedStyle,
      recommendedVoice: cfg.defaultVoice,
      mascotName: cfg.mascot,
      reason,
      confidence: "high",
      scores: ruleRes.scores,
      source: "llm",
    };
  } catch {
    return ruleRes;
  }
}

module.exports = {
  SUBJECT_CONFIG,
  GRADE_LABELS,
  classifyK12ByRules,
  classifyK12Smart,
  pickRecommendedStyle,
};
