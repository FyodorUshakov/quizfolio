import type {
  ChapterMeta,
  CourseBackupEntry,
  CourseBank,
  CourseUserData,
  ExamConfig,
  PracticeSession,
  Question,
  ScoringPoint,
  SyllabusPoint,
  ThemePreference,
  ZhixuExportPayload,
  ZhixuWorkspaceBackupPayload,
} from '../types/zhixu';

export interface ParseResult {
  bank: CourseBank;
  warnings: string[];
  errors: string[];
}

export function indexToOptionLetter(index: number): string {
  if (Number.isInteger(index) && index >= 0 && index < 26) {
    return String.fromCharCode(65 + index);
  }
  return String(index);
}

const OPTION_PREFIX_RE =
  /^\s*(?:[（(]([A-Za-z])[）)](?:\s*[\.、．:：]\s*|\s+|(?=[^\x00-\x7F]))|([A-Za-z])(?:[\.、．：]\s*|:\s+))(.+)$/s;

function extractPrefixedOption(text: string): { letter: string; body: string } | null {
  const match = text.match(OPTION_PREFIX_RE);
  if (!match) return null;
  const letter = (match[1] ?? match[2] ?? '').toUpperCase();
  const body = (match[3] ?? '').trim();
  if (!letter || !body) return null;
  return { letter, body };
}

function cleanOptionKey(rawKey: string): string {
  const cleaned = rawKey
    .trim()
    .replace(/^[（(]/, '')
    .replace(/[）)\.、．:：]+$/, '')
    .trim();
  if (/^[A-Za-z]$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  return cleaned || rawKey.trim();
}

function extractOptionObjectEntry(
  item: Record<string, unknown>,
  fallbackIndex: number,
): { rawKey: string; text: string; hasExplicitKey: boolean } {
  const explicitKey = item.key ?? item.letter ?? item.option ?? item.id ?? item.code;
  const hasDirectKey =
    explicitKey !== undefined && explicitKey !== null && String(explicitKey).trim() !== '';

  if (hasDirectKey) {
    const textVal =
      item.text ??
      item.content ??
      item.value ??
      item.analysis ??
      item.desc ??
      item.description ??
      item.label ??
      '';
    return {
      rawKey: String(explicitKey).trim(),
      text: String(textVal ?? '').trim(),
      hasExplicitKey: true,
    };
  }

  const hasOtherTextField =
    item.text !== undefined ||
    item.content !== undefined ||
    item.value !== undefined ||
    item.analysis !== undefined ||
    item.desc !== undefined ||
    item.description !== undefined;

  if (
    item.label !== undefined &&
    item.label !== null &&
    String(item.label).trim() !== '' &&
    hasOtherTextField
  ) {
    const textVal =
      item.text ??
      item.content ??
      item.value ??
      item.analysis ??
      item.desc ??
      item.description ??
      '';
    return {
      rawKey: String(item.label).trim(),
      text: String(textVal ?? '').trim(),
      hasExplicitKey: true,
    };
  }

  const textVal =
    item.text ??
    item.content ??
    item.value ??
    item.analysis ??
    item.desc ??
    item.description ??
    item.label ??
    '';
  return {
    rawKey: String(fallbackIndex),
    text: String(textVal ?? '').trim(),
    hasExplicitKey: false,
  };
}

function extractValueText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && !Array.isArray(v)) {
    const obj = v as Record<string, unknown>;
    const textVal =
      obj.text ??
      obj.content ??
      obj.value ??
      obj.analysis ??
      obj.desc ??
      obj.description ??
      obj.label ??
      '';
    return String(textVal ?? '').trim();
  }
  return String(v).trim();
}

function sortCanonicalLetterMap(map: Record<string, string>): Record<string, string> {
  const keys = Object.keys(map);
  if (keys.length > 1 && keys.every((k) => /^[A-Z]$/.test(k))) {
    const sorted: Record<string, string> = {};
    for (const k of [...keys].sort()) {
      sorted[k] = map[k];
    }
    return sorted;
  }
  return map;
}

export interface NormalizedOptionResult {
  map?: Record<string, string>;
  keyMapping: Map<string, string>;
}

export function normalizeOptionRecord(
  raw: unknown,
  fallbackKeyMapping?: Map<string, string>,
): NormalizedOptionResult {
  const keyMapping = new Map<string, string>();
  if (!raw || typeof raw !== 'object') {
    return { map: undefined, keyMapping };
  }

  if (Array.isArray(raw)) {
    if (raw.length === 0) return { map: undefined, keyMapping };

    const items: Array<{ idx: number; rawKey: string; text: string; hasExplicitKey: boolean }> = [];
    raw.forEach((item, idx) => {
      if (item === null || item === undefined) return;
      if (typeof item === 'object' && !Array.isArray(item)) {
        const entry = extractOptionObjectEntry(item as Record<string, unknown>, idx);
        items.push({ idx, ...entry });
      } else {
        items.push({
          idx,
          rawKey: String(idx),
          text: String(item).trim(),
          hasExplicitKey: false,
        });
      }
    });

    const nonEmpty = items.filter((it) => it.text !== '');
    if (nonEmpty.length === 0) return { map: undefined, keyMapping };

    const allImplicit = nonEmpty.every((it) => !it.hasExplicitKey);
    if (allImplicit) {
      const prefixed = nonEmpty.map((it) => extractPrefixedOption(it.text));
      const allPrefixed = prefixed.every((p): p is { letter: string; body: string } => p !== null);
      const uniqueLetters = new Set(prefixed.map((p) => p?.letter));
      if (allPrefixed && uniqueLetters.size === nonEmpty.length) {
        const map: Record<string, string> = {};
        nonEmpty.forEach((it, i) => {
          const parsed = prefixed[i]!;
          map[parsed.letter] = parsed.body;
          keyMapping.set(String(it.idx), parsed.letter);
          keyMapping.set(parsed.letter, parsed.letter);
        });
        return { map: sortCanonicalLetterMap(map), keyMapping };
      }
    }

    const numericExplicit =
      nonEmpty.every((it) => /^\d+$/.test(it.rawKey)) && nonEmpty.some((it) => it.hasExplicitKey);
    const minExplicitNum = numericExplicit
      ? Math.min(...nonEmpty.map((it) => Number(it.rawKey)))
      : 0;
    const maxExplicitNum = numericExplicit
      ? Math.max(...nonEmpty.map((it) => Number(it.rawKey)))
      : 0;

    const map: Record<string, string> = {};
    nonEmpty.forEach((it) => {
      let letter: string;
      if (it.hasExplicitKey) {
        if (/^\d+$/.test(it.rawKey)) {
          const num = Number(it.rawKey);
          const mapped = fallbackKeyMapping?.get(it.rawKey);
          if (mapped) {
            letter = mapped;
          } else if (minExplicitNum === 1 && maxExplicitNum <= 26) {
            letter = indexToOptionLetter(num - 1);
          } else if (num >= 0 && num < 26) {
            letter = indexToOptionLetter(num);
          } else {
            letter = indexToOptionLetter(it.idx);
          }
        } else {
          letter = cleanOptionKey(it.rawKey);
        }
        keyMapping.set(it.rawKey, letter);
      } else {
        letter = fallbackKeyMapping?.get(String(it.idx)) ?? indexToOptionLetter(it.idx);
      }
      keyMapping.set(String(it.idx), letter);
      map[letter] = it.text;
    });

    return { map: sortCanonicalLetterMap(map), keyMapping };
  }

  const rawEntries = Object.entries(raw as Record<string, unknown>);
  if (rawEntries.length === 0) return { map: undefined, keyMapping };

  const entries = rawEntries
    .map(([k, v]) => ({ rawKey: k.trim(), text: extractValueText(v) }))
    .filter((e) => e.text !== '');
  if (entries.length === 0) return { map: undefined, keyMapping };

  const allNumericKeys = entries.every((e) => /^\d+$/.test(e.rawKey));
  if (allNumericKeys) {
    const sorted = [...entries].sort((a, b) => Number(a.rawKey) - Number(b.rawKey));

    const prefixed = sorted.map((e) => extractPrefixedOption(e.text));
    const allPrefixed = prefixed.every((p): p is { letter: string; body: string } => p !== null);
    const uniqueLetters = new Set(prefixed.map((p) => p?.letter));
    if (allPrefixed && uniqueLetters.size === sorted.length) {
      const map: Record<string, string> = {};
      sorted.forEach((e, i) => {
        const parsed = prefixed[i]!;
        map[parsed.letter] = parsed.body;
        keyMapping.set(e.rawKey, parsed.letter);
        keyMapping.set(parsed.letter, parsed.letter);
      });
      return { map: sortCanonicalLetterMap(map), keyMapping };
    }

    const nums = sorted.map((e) => Number(e.rawKey));
    const minNum = nums[0];
    const maxNum = nums[nums.length - 1];
    const map: Record<string, string> = {};
    sorted.forEach((e, idx) => {
      const num = Number(e.rawKey);
      let letter = fallbackKeyMapping?.get(e.rawKey);
      if (!letter) {
        if (minNum === 0 && maxNum < 26) {
          letter = indexToOptionLetter(num);
        } else if (minNum === 1 && maxNum <= 26) {
          letter = indexToOptionLetter(num - 1);
        } else {
          letter = indexToOptionLetter(idx);
        }
      }
      keyMapping.set(e.rawKey, letter);
      map[letter] = e.text;
    });
    return { map: sortCanonicalLetterMap(map), keyMapping };
  }

  const map: Record<string, string> = {};
  for (const e of entries) {
    const letter = cleanOptionKey(e.rawKey);
    keyMapping.set(e.rawKey, letter);
    map[letter] = e.text;
  }
  return { map: sortCanonicalLetterMap(map), keyMapping };
}

export function normalizeOptionMap(raw: unknown): Record<string, string> | undefined {
  return normalizeOptionRecord(raw).map;
}

export function normalizeObjectiveAnswer(
  rawAnswer: unknown,
  normalizedOptions: Record<string, string> | undefined,
  keyMapping: Map<string, string>,
): string | undefined {
  if (rawAnswer === undefined || rawAnswer === null) return undefined;
  const trimmed = String(rawAnswer).trim();
  if (!trimmed) return '';
  if (!normalizedOptions || Object.keys(normalizedOptions).length === 0) {
    return cleanOptionKey(trimmed);
  }

  const mapped = keyMapping.get(trimmed);
  if (mapped && mapped in normalizedOptions) {
    return mapped;
  }

  const cleaned = cleanOptionKey(trimmed);
  if (/^[A-Z]$/.test(cleaned)) {
    const allLetterKeys = Object.keys(normalizedOptions).every((k) => /^[A-Z]$/.test(k));
    if (cleaned in normalizedOptions || allLetterKeys) {
      return cleaned;
    }
  }

  const prefixed = extractPrefixedOption(trimmed);
  if (prefixed && normalizedOptions[prefixed.letter] === prefixed.body) {
    return prefixed.letter;
  }

  if (/^[A-Za-z](?:[\s,，、;；/]+[A-Za-z])+$/.test(trimmed)) {
    const letters = trimmed.toUpperCase().replace(/[^A-Z]/g, '');
    if (letters && [...letters].every((ch) => ch in normalizedOptions)) {
      return letters;
    }
  }

  const exactMatches = Object.entries(normalizedOptions).filter(([, text]) => text === trimmed);
  if (exactMatches.length === 1) {
    return exactMatches[0][0];
  }

  return trimmed;
}

export function isObjectiveAnswerCorrect(
  userAnswer: string | undefined,
  expectedAnswer: string | undefined,
): boolean {
  const actual = (userAnswer ?? '').trim().toUpperCase();
  const expected = (expectedAnswer ?? '').trim().toUpperCase();
  return Boolean(actual && expected && actual === expected);
}

function isSameOptionMap(
  raw: unknown,
  normalized: Record<string, string> | undefined,
): boolean {
  if (Array.isArray(raw)) return false;
  if (!raw && !normalized) return true;
  if (!raw || !normalized || typeof raw !== 'object') return false;
  const rawObj = raw as Record<string, unknown>;
  const rawKeys = Object.keys(rawObj);
  const normKeys = Object.keys(normalized);
  if (rawKeys.length !== normKeys.length) return false;
  for (let i = 0; i < rawKeys.length; i += 1) {
    if (rawKeys[i] !== normKeys[i] || rawObj[rawKeys[i]] !== normalized[normKeys[i]]) {
      return false;
    }
  }
  return true;
}

export function normalizeQuestion(question: Question): { question: Question; changed: boolean } {
  const optsResult = normalizeOptionRecord(question.options);
  const oaResult = normalizeOptionRecord(question.optionAnalysis, optsResult.keyMapping);
  const isObj =
    Boolean(optsResult.map && Object.keys(optsResult.map).length > 0) ||
    ['A1', 'A2', 'A3', 'B'].includes(question.questionType);
  const nextAnswer = isObj
    ? normalizeObjectiveAnswer(question.answer, optsResult.map, optsResult.keyMapping)
    : question.answer;

  const changed =
    !isSameOptionMap(question.options, optsResult.map) ||
    !isSameOptionMap(question.optionAnalysis, oaResult.map) ||
    question.answer !== nextAnswer;

  if (!changed) {
    return { question, changed: false };
  }

  return {
    question: {
      ...question,
      options: optsResult.map,
      optionAnalysis: oaResult.map,
      answer: nextAnswer,
    },
    changed: true,
  };
}

export function normalizeCourseBank(bank: CourseBank): { bank: CourseBank; changed: boolean } {
  if (!Array.isArray(bank.questions)) {
    return { bank, changed: false };
  }
  let changed = false;
  const nextQuestions = bank.questions.map((q) => {
    const res = normalizeQuestion(q);
    if (res.changed) changed = true;
    return res.question;
  });
  if (!changed) {
    return { bank, changed: false };
  }
  return {
    bank: {
      ...bank,
      questions: nextQuestions,
    },
    changed: true,
  };
}

export function mapLegacyNumericOptionKey(
  key: string,
  question: Question | undefined,
): string {
  const trimmed = key.trim();
  if (!question || !question.options || Object.keys(question.options).length === 0) {
    return key;
  }
  if (trimmed in question.options) return trimmed;
  if (/^\d+$/.test(trimmed)) {
    const letter = indexToOptionLetter(Number(trimmed));
    if (letter in question.options) return letter;
  }
  const upper = trimmed.toUpperCase();
  if (upper in question.options) return upper;
  return key;
}

export function normalizeCourseUserData(
  data: CourseUserData,
  bank: CourseBank | undefined,
): { data: CourseUserData; changed: boolean } {
  if (!bank) return { data, changed: false };

  const questionMap = new Map(bank.questions.map((q) => [q.id, q]));
  let changed = false;

  const nextEliminated: Record<string, string[]> = {};
  for (const [qId, letters] of Object.entries(data.eliminated ?? {})) {
    if (!Array.isArray(letters)) continue;
    const q = questionMap.get(qId);
    const mapped = Array.from(
      new Set(letters.map((l) => mapLegacyNumericOptionKey(String(l), q))),
    );
    if (mapped.length !== letters.length || mapped.some((l, i) => l !== letters[i])) {
      changed = true;
    }
    if (mapped.length > 0) nextEliminated[qId] = mapped;
  }

  const nextRecords: CourseUserData['records'] = {};
  for (const [qId, rec] of Object.entries(data.records ?? {})) {
    const q = questionMap.get(qId);
    if (rec && typeof rec.lastAnswer === 'string') {
      const mappedAnswer = mapLegacyNumericOptionKey(rec.lastAnswer, q);
      if (mappedAnswer !== rec.lastAnswer) {
        changed = true;
        nextRecords[qId] = { ...rec, lastAnswer: mappedAnswer };
        continue;
      }
    }
    nextRecords[qId] = rec;
  }

  if (!changed) {
    return { data, changed: false };
  }

  return {
    data: {
      ...data,
      records: nextRecords,
      eliminated: nextEliminated,
    },
    changed: true,
  };
}

export const SAMPLE_TEXT_TEMPLATE = `【A1】1
章节：神经病学总论
考点：上运动神经元与下运动神经元鉴别
题干：上运动神经元瘫痪最具特征性的体征是？
A. 肌张力显著降低
B. 早期出现明显肌萎缩
C. 腱反射亢进伴病理反射阳性
D. 神经传导速度显著减慢
E. 肌束颤动明显
答案：C
解析：上运动神经元损害解除对脊髓前角细胞的抑制，表现为痉挛性瘫痪、腱反射亢进与病理反射阳性。
选项分析：
A：属于下运动神经元瘫痪表现。
B：早期肌萎缩提示脊髓前角或周围神经病变。
C：正确，锥体束损害典型表现。
D：常见于周围神经脱髓鞘病变。
E：肌束颤动常见于脊髓前角细胞病变。
---
【A2】1
章节：脑血管疾病
考点：蛛网膜下腔出血首选检查
题干：患者突发炸裂样剧烈头痛伴呕吐、颈强直，无明显偏瘫，急诊首选检查是？
A. 腰椎穿刺
B. 头颅 CT 平扫
C. 脑电图
D. 经颅多普勒超声
E. 头颅 MRA
答案：B
解析：疑似蛛网膜下腔出血时首选急诊头颅 CT 平扫以明确出血并排除高颅压脑疝风险。
---
【简答题】5
章节：神经病学总论
考点：中枢性与周围性面瘫鉴别
题干：简述中枢性面神经麻痹与周围性面神经麻痹的主要鉴别要点。
参考答案：中枢性面瘫仅累及病灶对侧眼裂以下表情肌（可皱额、闭眼）；周围性面瘫累及病灶同侧上、下面部全部表情肌（不能皱额、闭眼不能）。
评分点：
- 中枢性面瘫仅累及对侧下部面肌，皱额与闭眼保留（2.5分）
- 周围性面瘫累及同侧上、下部全部面肌，不能皱额与闭眼（2.5分）`;

export const AI_JSON_PROMPT_TEMPLATE = `请将我提供的学习资料整理为「题册（QuizFolio）」标准 JSON 题库格式（zhixu.custom.v1），以便直接粘贴到「导入题库」或保存为 .json 文件导入。请严格遵守以下规则：

【一、JSON 语法硬性要求】
1. 仅输出一个合法的纯 JSON 对象，不要输出任何开场白、总结说明或 Markdown 代码块围栏（不要写 \`\`\`json）。
2. 所有键名与字符串值必须使用英文双引号，不得包含注释（//）或尾随逗号；正文若含双引号请转义为 \\" 或改用中文引号「」。

【二、顶层结构与字段规范】
- format：固定填 "zhixu.custom.v1"
- id：全小写英文/数字短横线标识（如 "neurology-final"）
- name：题库名称；subject：学科名称；version：填 1；subtitle：简短副标题（可选）
- chapters：章节数组，每项为 { "name": "章节名", "weight": 占比整数(可选) }
- syllabus：考纲考点数组，每项包含 id（如 "SYL-01"）、chapter、topic、knowledgePoint、importance（"核心"|"重要"|"一般"）、level（"掌握"|"熟悉"|"了解"）、frequency（"高频"|"中频"|"低频"）、syllabusReference（可选）
- exam：模拟考试配置（可选），含 minutes（考试时长分钟）与 slots（[{ "type": "A1", "count": 20, "points": 1 }]）
- questions：题目数组，每道题必须包含 id（唯一，如 "Q001"）、questionType、points（数字分值）、chapter（必须与 chapters[].name 一致）、stem（题干）

【三、客观题（A1 / A2 / A3 / B）严格要求】
1. options 必须是以大写字母 "A"、"B"、"C"、"D"、"E" 为键的 JSON 对象（Record<string, string>），严禁使用数组 ["..."] 或数字键 {"0": "..."}！选项内容不要重复带 "A." 前缀。
2. optionAnalysis（逐项解析）同样必须是以大写字母 "A"~"E" 为键的 JSON 对象，与 options 的键一一对应，严禁使用数组！
3. answer 必须是大写选项字母（如 "C"），与 options 的键严格一致。
4. A3 / B 共用病例题请为同组题目填写相同的 group（如 "CASE-01"）和 caseStem（共用病例内容）。
5. 建议填写 explanation（总解析）、commonMistakes（易错提醒）、knowledgePoint、pointId（对应 syllabus[].id）与 highFrequency（核心高频题填 true）。

【四、主观题（简答题 / 案例分析题 / 论述题）要求】
1. 不要填写 options 和 optionAnalysis 字段。
2. answer 填写完整参考答案文本。
3. scoringPoints 填写得分点数组，每项为 { "text": "得分要点", "score": 分值数字 }，各得分点分值之和应等于 points。

【五、标准输出示例（严格按此结构生成）】
{
  "format": "zhixu.custom.v1",
  "id": "neurology-custom",
  "name": "神经病学复习题库",
  "version": 1,
  "subject": "神经病学",
  "subtitle": "期末高频考点",
  "chapters": [
    { "name": "神经病学总论", "weight": 40 },
    { "name": "脑血管疾病", "weight": 60 }
  ],
  "syllabus": [
    {
      "id": "SYL-01",
      "chapter": "神经病学总论",
      "topic": "诊断程序",
      "knowledgePoint": "神经系统疾病定向、定位与定性诊断步骤",
      "importance": "核心",
      "level": "掌握",
      "frequency": "高频",
      "syllabusReference": "第 1 章"
    },
    {
      "id": "SYL-02",
      "chapter": "脑血管疾病",
      "topic": "蛛网膜下腔出血",
      "knowledgePoint": "蛛网膜下腔出血急诊首选检查",
      "importance": "核心",
      "level": "掌握",
      "frequency": "高频",
      "syllabusReference": "第 8 章"
    }
  ],
  "exam": {
    "minutes": 60,
    "slots": [
      { "type": "A1", "count": 1, "points": 1 },
      { "type": "A3", "count": 1, "points": 1 },
      { "type": "简答题", "count": 1, "points": 5 }
    ]
  },
  "questions": [
    {
      "id": "Q001",
      "questionType": "A1",
      "points": 1,
      "chapter": "神经病学总论",
      "topic": "诊断程序",
      "knowledgePoint": "神经系统疾病定向、定位与定性诊断步骤",
      "pointId": "SYL-01",
      "highFrequency": true,
      "stem": "已经定向为神经系统疾病，按临床诊断程序下一步是什么？",
      "options": {
        "A": "病因诊断",
        "B": "定性诊断",
        "C": "定位诊断",
        "D": "定向诊断",
        "E": "功能评定"
      },
      "answer": "C",
      "explanation": "神经系统疾病诊断遵循「定向 -> 定位 -> 定性」程序，定向后下一步应先根据症状体征确定受损解剖部位（定位诊断）。",
      "optionAnalysis": {
        "A": "病因诊断属于定性诊断的一部分，在定位之后进行。",
        "B": "定性诊断在定位明确后结合病程与辅检确定病变性质。",
        "C": "正确，先由体征分布确定受损解剖结构。",
        "D": "题干已完成定向诊断。",
        "E": "功能评定用于康复与预后评估，非诊断下一步。"
      },
      "commonMistakes": "切勿颠倒「先定位、后定性」的神经科核心诊断顺序。"
    },
    {
      "id": "Q002",
      "questionType": "A3",
      "points": 1,
      "chapter": "脑血管疾病",
      "pointId": "SYL-02",
      "highFrequency": true,
      "group": "CASE-01",
      "caseStem": "患者男，52 岁，活动中突发剧烈炸裂样头痛伴呕吐 2 小时，查体颈强直阳性，无明显肢体偏瘫。",
      "stem": "该患者急诊首选的辅助检查是？",
      "options": {
        "A": "腰椎穿刺",
        "B": "头颅 CT 平扫",
        "C": "脑电图",
        "D": "经颅多普勒超声",
        "E": "头颅 MRA"
      },
      "answer": "B",
      "explanation": "疑似蛛网膜下腔出血时首选急诊头颅 CT 平扫以明确蛛网膜下腔高密度影，并避免盲目腰穿诱发脑疝。"
    },
    {
      "id": "Q003",
      "questionType": "简答题",
      "points": 5,
      "chapter": "神经病学总论",
      "pointId": "SYL-01",
      "stem": "简述中枢性面神经麻痹与周围性面神经麻痹的主要鉴别要点。",
      "answer": "中枢性面瘫仅累及病灶对侧眼裂以下表情肌（可皱额、闭眼）；周围性面瘫累及病灶同侧上、下面部全部表情肌（不能皱额、不能闭眼）。",
      "scoringPoints": [
        { "text": "中枢性面瘫仅累及对侧下部面肌，皱额与闭眼保留", "score": 2.5 },
        { "text": "周围性面瘫累及同侧上、下部全部面肌，不能皱额与闭眼", "score": 2.5 }
      ]
    }
  ]
}

请根据我接下来发给你的资料，严格按照上述 JSON 规范生成题库：`;

export const AI_PROMPT_TEMPLATE = `请将我提供的学习资料整理为「题册」标准文本格式，方便直接粘贴到「制作题库」导入。严格遵循以下规则：
1. 每道题之间用单独一行 --- 分隔。
2. 第一行写题型与分值，如：【A1】1、【A2】1、【A3】1、【B】1、【简答题】5、【案例分析题】10。
3. 客观题包含字段：章节：、考点：、题干：、A. ~ E. 选项、答案：、解析：，可选填「选项分析：」「易错提醒：」。
4. A3/B 共用题干题请补充「病例组：组号」和「共用题干：病例内容」。
5. 主观题包含字段：章节：、考点：、题干：、参考答案：、评分点：（每条以 "- 得分点描述（X分）" 书写）。
6. 仅输出纯文本题目块，不要包裹多余解释或 Markdown 代码围栏。`;

export function makeSlug(input: string): string {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `course-${Date.now()}`;
}

export function countTextBlocks(raw: string): number {
  return raw
    .split(/\n\s*---+\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean).length;
}

export function parseTextToBank(options: {
  rawText: string;
  bankName: string;
  subject: string;
  defaultChapter: string;
  enableExam?: boolean;
  examMinutes?: number;
}): ParseResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  const blocks = options.rawText
    .split(/\n\s*---+\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length === 0) {
    errors.push('未检测到任何题块，请先粘贴试卷文本或点击“填入格式示例”。');
  }

  const questions: Question[] = [];
  const chapterSet = new Set<string>();
  const syllabusMap = new Map<string, SyllabusPoint>();
  const caseStemByGroup = new Map<string, string>();

  blocks.forEach((block, idx) => {
    const lines = block.split(/\r?\n/).map((l) => l.trimEnd());
    const header = lines[0]?.trim() ?? '';
    const headerMatch = header.match(/^【([^】]+)】\s*(\d+(?:\.\d+)?)?/);

    let questionType = 'A1';
    let points = 1;
    let bodyStart = 0;
    if (headerMatch) {
      questionType = headerMatch[1].trim();
      points = headerMatch[2] ? Number(headerMatch[2]) : ['简答题', '论述题'].includes(questionType) ? 5 : questionType === '案例分析题' ? 10 : 1;
      bodyStart = 1;
    } else {
      warnings.push(`第 ${idx + 1} 题缺少【题型】标题行，已默认按 A1（1 分）解析。`);
    }

    let chapter = options.defaultChapter.trim() || '默认章节';
    let knowledgePoint = '';
    let group = '';
    let caseStem = '';
    let stem = '';
    let answer = '';
    let explanation = '';
    let commonMistakes = '';
    const opts: Record<string, string> = {};
    const optionAnalysis: Record<string, string> = {};
    const scoringPoints: ScoringPoint[] = [];

    let section:
      | 'none'
      | 'stem'
      | 'caseStem'
      | 'explanation'
      | 'optionAnalysis'
      | 'answer'
      | 'scoringPoints'
      | 'commonMistakes' = 'none';

    for (let i = bodyStart; i < lines.length; i += 1) {
      const rawLine = lines[i].trim();
      if (!rawLine) continue;

      const optMatch = rawLine.match(/^([A-H])[\.、．:：\s]+(.+)$/);
      if (optMatch && section !== 'optionAnalysis') {
        opts[optMatch[1]] = optMatch[2].trim();
        section = 'none';
        continue;
      }

      if (section === 'optionAnalysis') {
        const oaMatch = rawLine.match(/^([A-H])[\.、．:：\s]+(.+)$/);
        if (oaMatch) {
          optionAnalysis[oaMatch[1]] = oaMatch[2].trim();
          continue;
        }
      }

      if (/^章节[:：]/.test(rawLine)) {
        chapter = rawLine.replace(/^章节[:：]\s*/, '').trim() || chapter;
        section = 'none';
      } else if (/^考点[:：]/.test(rawLine)) {
        knowledgePoint = rawLine.replace(/^考点[:：]\s*/, '').trim();
        section = 'none';
      } else if (/^病例组[:：]/.test(rawLine)) {
        group = rawLine.replace(/^病例组[:：]\s*/, '').trim();
        section = 'none';
      } else if (/^共用题干[:：]/.test(rawLine)) {
        caseStem = rawLine.replace(/^共用题干[:：]\s*/, '').trim();
        section = 'caseStem';
      } else if (/^题干[:：]/.test(rawLine)) {
        stem = rawLine.replace(/^题干[:：]\s*/, '').trim();
        section = 'stem';
      } else if (/^(?:参考答案|答案)[:：]/.test(rawLine)) {
        answer = rawLine.replace(/^(?:参考答案|答案)[:：]\s*/, '').trim();
        section = 'answer';
      } else if (/^解析[:：]/.test(rawLine)) {
        explanation = rawLine.replace(/^解析[:：]\s*/, '').trim();
        section = 'explanation';
      } else if (/^选项分析[:：]/.test(rawLine)) {
        section = 'optionAnalysis';
      } else if (/^易错提醒[:：]/.test(rawLine)) {
        commonMistakes = rawLine.replace(/^易错提醒[:：]\s*/, '').trim();
        section = 'commonMistakes';
      } else if (/^评分点[:：]/.test(rawLine)) {
        section = 'scoringPoints';
      } else if (section === 'scoringPoints') {
        const cleanItem = rawLine.replace(/^[-•*\d.、\s]+/, '').trim();
        const scoreMatch = cleanItem.match(/[（(]\s*(\d+(?:\.\d+)?)\s*分?\s*[）)]\s*$/);
        const itemScore = scoreMatch ? Number(scoreMatch[1]) : 1;
        const text = scoreMatch ? cleanItem.replace(scoreMatch[0], '').trim() : cleanItem;
        if (text) scoringPoints.push({ text, score: itemScore });
      } else if (section === 'stem') {
        stem = stem ? `${stem}\n${rawLine}` : rawLine;
      } else if (section === 'caseStem') {
        caseStem = caseStem ? `${caseStem}\n${rawLine}` : rawLine;
      } else if (section === 'explanation') {
        explanation = explanation ? `${explanation}\n${rawLine}` : rawLine;
      } else if (section === 'answer') {
        answer = answer ? `${answer}\n${rawLine}` : rawLine;
      } else if (section === 'commonMistakes') {
        commonMistakes = commonMistakes ? `${commonMistakes}\n${rawLine}` : rawLine;
      } else if (!stem) {
        stem = rawLine;
        section = 'stem';
      }
    }

    if (group && caseStem) {
      caseStemByGroup.set(group, caseStem);
    } else if (group && !caseStem && caseStemByGroup.has(group)) {
      caseStem = caseStemByGroup.get(group) ?? '';
    }

    if (!stem) {
      errors.push(`第 ${idx + 1} 题缺少题干内容。`);
      return;
    }

    const isObj = ['A1', 'A2', 'A3', 'B'].includes(questionType) || Object.keys(opts).length > 0;
    if (isObj && Object.keys(opts).length < 2) {
      errors.push(`第 ${idx + 1} 题（${questionType}）选项不足 2 项。`);
    }
    if (isObj && !answer) {
      warnings.push(`第 ${idx + 1} 题未检测到“答案：”，将无法自动判分。`);
    }

    chapterSet.add(chapter);
    let pointId: string | undefined;
    if (knowledgePoint) {
      const key = `${chapter}::${knowledgePoint}`;
      if (!syllabusMap.has(key)) {
        const spId = `SP-${syllabusMap.size + 1}`;
        syllabusMap.set(key, {
          id: spId,
          chapter,
          knowledgePoint,
          importance: '重要',
          level: '掌握',
          frequency: '中频',
        });
      }
      pointId = syllabusMap.get(key)?.id;
    }

    questions.push({
      id: `Q${String(idx + 1).padStart(3, '0')}`,
      questionType,
      points,
      subject: options.subject.trim() || options.bankName.trim(),
      stem,
      group: group || undefined,
      caseStem: caseStem || undefined,
      options: isObj ? opts : undefined,
      answer: isObj ? answer.toUpperCase().replace(/[^A-H]/g, '') : answer,
      optionAnalysis: Object.keys(optionAnalysis).length > 0 ? optionAnalysis : undefined,
      explanation: explanation || undefined,
      commonMistakes: commonMistakes || undefined,
      scoringPoints: !isObj && scoringPoints.length > 0 ? scoringPoints : undefined,
      chapter,
      knowledgePoint: knowledgePoint || undefined,
      pointId,
    });
  });

  const chapters: ChapterMeta[] = Array.from(chapterSet).map((name) => ({ name }));

  let exam: ExamConfig | undefined;
  if (options.enableExam && questions.length > 0) {
    const typeCounts = new Map<string, { count: number; points: number }>();
    for (const q of questions) {
      const prev = typeCounts.get(q.questionType);
      if (prev) {
        prev.count += 1;
      } else {
        typeCounts.set(q.questionType, { count: 1, points: q.points || 1 });
      }
    }
    exam = {
      minutes: Math.max(5, options.examMinutes ?? 60),
      slots: Array.from(typeCounts.entries()).map(([type, info]) => ({
        type,
        count: info.count,
        points: info.points,
      })),
    };
  }

  const name = options.bankName.trim() || '自定义题库';
  const subject = options.subject.trim() || name;

  const bank: CourseBank = {
    id: makeSlug(name),
    format: 'zhixu.custom.v1',
    name,
    version: 1,
    subject,
    chapters,
    syllabus: Array.from(syllabusMap.values()),
    questions,
    exam,
    updatedAt: Date.now(),
  };

  return { bank, warnings, errors };
}

export interface NormalizedImport {
  kind: 'workspace' | 'full' | 'bank' | 'records';
  bank?: CourseBank;
  data?: Partial<CourseUserData>;
  session?: PracticeSession | null;
  courses?: CourseBackupEntry[];
  theme?: ThemePreference;
  warnings: string[];
}

function isThemePreference(v: unknown): v is ThemePreference {
  return v === 'system' || v === 'light' || v === 'dark';
}

function normalizeRawBankCandidate(
  bankCandidate: Record<string, unknown>,
  warnings: string[],
): CourseBank {
  const rawQuestions = Array.isArray(bankCandidate.questions) ? bankCandidate.questions : [];
  if (rawQuestions.length === 0) {
    throw new Error('题库中不包含任何有效题目（questions 为空）。');
  }

  const name = String(bankCandidate.name || bankCandidate.subject || '导入课程').trim();
  const subject = String(bankCandidate.subject || name).trim();
  const id = String(bankCandidate.id || makeSlug(name));

  const chapterNames = new Set<string>();
  const questions: Question[] = rawQuestions.map((item, idx) => {
    const q = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const chapter = String(q.chapter || '未分章节').trim();
    chapterNames.add(chapter);
    const questionType = String(q.questionType || 'A1');
    const optsResult = normalizeOptionRecord(q.options);
    const oaResult = normalizeOptionRecord(
      q.optionAnalysis ?? q.option_analysis,
      optsResult.keyMapping,
    );
    const isObj =
      Boolean(optsResult.map && Object.keys(optsResult.map).length > 0) ||
      ['A1', 'A2', 'A3', 'B'].includes(questionType);
    const answer = isObj
      ? normalizeObjectiveAnswer(q.answer, optsResult.map, optsResult.keyMapping)
      : q.answer !== undefined && q.answer !== null
        ? String(q.answer)
        : undefined;
    return {
      id: String(q.id || `Q${idx + 1}`),
      questionType,
      points: Number(q.points) || 1,
      subject: q.subject ? String(q.subject) : subject,
      difficulty: q.difficulty ? String(q.difficulty) : undefined,
      stem: String(q.stem || '').trim(),
      group: q.group ? String(q.group) : undefined,
      caseStem: q.caseStem ? String(q.caseStem) : undefined,
      options: optsResult.map,
      answer,
      optionAnalysis: oaResult.map,
      explanation: q.explanation ? String(q.explanation) : undefined,
      commonMistakes: q.commonMistakes ? String(q.commonMistakes) : undefined,
      reference: q.reference ? String(q.reference) : undefined,
      referenceUrl: q.referenceUrl ? String(q.referenceUrl) : undefined,
      tags: Array.isArray(q.tags) ? q.tags.map(String) : undefined,
      scoringPoints: Array.isArray(q.scoringPoints)
        ? (q.scoringPoints as ScoringPoint[])
        : undefined,
      clinicalNote: q.clinicalNote ? String(q.clinicalNote) : undefined,
      pointId: q.pointId ? String(q.pointId) : undefined,
      chapter,
      topic: q.topic ? String(q.topic) : undefined,
      knowledgePoint: q.knowledgePoint ? String(q.knowledgePoint) : undefined,
      highFrequency: Boolean(q.highFrequency),
    };
  });

  const chapters: ChapterMeta[] =
    Array.isArray(bankCandidate.chapters) && bankCandidate.chapters.length > 0
      ? (bankCandidate.chapters as ChapterMeta[])
      : Array.from(chapterNames).map((c) => ({ name: c }));

  const syllabus: SyllabusPoint[] = Array.isArray(bankCandidate.syllabus)
    ? (bankCandidate.syllabus as SyllabusPoint[])
    : [];

  if (syllabus.length === 0) {
    warnings.push(`题库「${name}」未包含独立考纲列表，考纲覆盖页将显示为空或按题目统计。`);
  }

  return {
    id,
    format: String(bankCandidate.format || 'zhixu.custom.v1'),
    name,
    version: Number(bankCandidate.version) || 1,
    subject,
    subtitle: bankCandidate.subtitle ? String(bankCandidate.subtitle) : undefined,
    isBuiltin: bankCandidate.isBuiltin === true,
    chapters,
    syllabus,
    questions,
    exam: bankCandidate.exam as ExamConfig | undefined,
    updatedAt: Date.now(),
  };
}

function normalizeRawDataCandidate(
  dataCandidate: Record<string, unknown>,
  normalizedBank?: CourseBank,
): CourseUserData {
  const rawUserData: CourseUserData = {
    records:
      dataCandidate.records && typeof dataCandidate.records === 'object'
        ? (dataCandidate.records as CourseUserData['records'])
        : {},
    stars: Array.isArray(dataCandidate.stars) ? dataCandidate.stars.map(String) : [],
    flags: Array.isArray(dataCandidate.flags) ? dataCandidate.flags.map(String) : [],
    eliminated:
      dataCandidate.eliminated && typeof dataCandidate.eliminated === 'object'
        ? (dataCandidate.eliminated as Record<string, string[]>)
        : {},
    theme: isThemePreference(dataCandidate.theme) ? dataCandidate.theme : undefined,
  };
  return normalizedBank
    ? normalizeCourseUserData(rawUserData, normalizedBank).data
    : rawUserData;
}

export function normalizePracticeSession(
  rawSession: unknown,
  bank?: CourseBank,
): { session: PracticeSession | null; changed: boolean } {
  if (!rawSession || typeof rawSession !== 'object' || Array.isArray(rawSession)) {
    return { session: null, changed: false };
  }
  const s = rawSession as PracticeSession;
  if (!Array.isArray(s.questionIds) || !s.answers || typeof s.answers !== 'object') {
    return { session: null, changed: false };
  }
  if (!bank) {
    return { session: s, changed: false };
  }

  const questionMap = new Map(bank.questions.map((q) => [q.id, q]));
  let changed = false;
  const nextAnswers: Record<string, string> = {};
  for (const [qId, ans] of Object.entries(s.answers)) {
    const q = questionMap.get(qId);
    const mapped = typeof ans === 'string' ? mapLegacyNumericOptionKey(ans, q) : ans;
    if (mapped !== ans) changed = true;
    nextAnswers[qId] = mapped;
  }

  if (!changed) {
    return { session: s, changed: false };
  }
  return {
    session: {
      ...s,
      answers: nextAnswers,
    },
    changed: true,
  };
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.replace(/^\uFEFF/, '').trim();
  const fenced = trimmed.match(/^```(?:json|jsonc)?\s*\r?\n([\s\S]*?)\r?\n```\s*$/i);
  if (fenced) return fenced[1].trim();
  return trimmed;
}

export function parseAndValidateJsonImport(jsonText: string): NormalizedImport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonCodeFences(jsonText));
  } catch (e) {
    throw new Error(`JSON 格式解析失败：${e instanceof Error ? e.message : String(e)}`);
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('文件内容必须是有效的 JSON 对象或课程数组。');
  }

  const warnings: string[] = [];

  // Case 0A: Direct array of courses/banks (e.g., [ { bank, data }, ... ] or [ { questions: [...] }, ... ])
  if (Array.isArray(parsed)) {
    const courses: CourseBackupEntry[] = [];
    parsed.forEach((item, idx) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return;
      const entryObj = item as Record<string, unknown>;
      const rawBank =
        entryObj.bank && typeof entryObj.bank === 'object'
          ? (entryObj.bank as Record<string, unknown>)
          : Array.isArray(entryObj.questions)
            ? entryObj
            : null;
      if (!rawBank) {
        warnings.push(`第 ${idx + 1} 项未包含有效题库字段，已跳过。`);
        return;
      }
      const bank = normalizeRawBankCandidate(rawBank, warnings);
      const rawData =
        entryObj.data && typeof entryObj.data === 'object'
          ? (entryObj.data as Record<string, unknown>)
          : null;
      const data = rawData ? normalizeRawDataCandidate(rawData, bank) : undefined;
      const session = normalizePracticeSession(entryObj.session, bank).session;
      courses.push({ bank, data, session });
    });

    if (courses.length === 0) {
      throw new Error('数组中未识别到任何有效题库。');
    }

    return {
      kind: 'workspace',
      courses,
      warnings,
    };
  }

  const obj = parsed as Record<string, unknown>;

  // Case 0B: Full workspace backup { format: 'zhixu.workspace.v1', courses: [...], theme?: ... }
  //          or { banks: [...], dataByCourseId?: {...}, sessionsByCourseId?: {...} }
  if (Array.isArray(obj.courses) || Array.isArray(obj.banks)) {
    const rawList = (Array.isArray(obj.courses) ? obj.courses : obj.banks) as unknown[];
    const dataMap =
      (obj.dataByCourseId && typeof obj.dataByCourseId === 'object'
        ? obj.dataByCourseId
        : obj.userDataByCourseId && typeof obj.userDataByCourseId === 'object'
          ? obj.userDataByCourseId
          : null) as Record<string, unknown> | null;
    const sessionMap =
      (obj.sessionsByCourseId && typeof obj.sessionsByCourseId === 'object'
        ? obj.sessionsByCourseId
        : null) as Record<string, unknown> | null;

    const courses: CourseBackupEntry[] = [];
    rawList.forEach((item, idx) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return;
      const entryObj = item as Record<string, unknown>;
      const rawBank =
        entryObj.bank && typeof entryObj.bank === 'object'
          ? (entryObj.bank as Record<string, unknown>)
          : Array.isArray(entryObj.questions)
            ? entryObj
            : null;
      if (!rawBank) {
        warnings.push(`备份中第 ${idx + 1} 门课程缺少题库内容，已跳过。`);
        return;
      }
      const bank = normalizeRawBankCandidate(rawBank, warnings);
      const rawData =
        entryObj.data && typeof entryObj.data === 'object'
          ? (entryObj.data as Record<string, unknown>)
          : dataMap && dataMap[bank.id] && typeof dataMap[bank.id] === 'object'
            ? (dataMap[bank.id] as Record<string, unknown>)
            : null;
      const data = rawData ? normalizeRawDataCandidate(rawData, bank) : undefined;
      const rawSession =
        entryObj.session !== undefined
          ? entryObj.session
          : sessionMap
            ? sessionMap[bank.id]
            : undefined;
      const session = normalizePracticeSession(rawSession, bank).session;
      courses.push({ bank, data, session });
    });

    if (courses.length === 0) {
      throw new Error('全量备份中不包含任何有效课程题库。');
    }

    return {
      kind: 'workspace',
      courses,
      theme: isThemePreference(obj.theme) ? obj.theme : undefined,
      warnings,
    };
  }

  // Case 1: Wrapped { bank, data } payload (compatible with zhixu.custom.v1 full backup)
  const rawBank = (obj.bank && typeof obj.bank === 'object' ? obj.bank : null) as
    | Record<string, unknown>
    | null;
  const rawData = (obj.data && typeof obj.data === 'object' ? obj.data : null) as
    | Record<string, unknown>
    | null;

  // Case 2: Direct bank object { questions: [...], ... }
  const bankCandidate = rawBank ?? (Array.isArray(obj.questions) ? obj : null);

  // Case 3: Records-only object { records: {...}, stars: [...], flags: [...] }
  const dataCandidate =
    rawData ??
    (!bankCandidate && (obj.records || obj.stars || obj.flags) ? obj : null);

  if (!bankCandidate && !dataCandidate) {
    throw new Error(
      '未识别到题库（questions）、多课程全量备份（courses/banks）或学习记录（records/stars/flags）字段。',
    );
  }

  const normalizedBank = bankCandidate
    ? normalizeRawBankCandidate(bankCandidate, warnings)
    : undefined;
  const normalizedData = dataCandidate
    ? normalizeRawDataCandidate(dataCandidate, normalizedBank)
    : undefined;
  const normalizedSession =
    normalizedBank && obj.session !== undefined
      ? normalizePracticeSession(obj.session, normalizedBank).session
      : undefined;

  const kind: NormalizedImport['kind'] =
    normalizedBank && normalizedData ? 'full' : normalizedBank ? 'bank' : 'records';

  return {
    kind,
    bank: normalizedBank,
    data: normalizedData,
    session: normalizedSession,
    warnings,
  };
}

export function buildExportJson(
  payload: ZhixuExportPayload | ZhixuWorkspaceBackupPayload,
): string {
  return JSON.stringify(payload, null, 2);
}
