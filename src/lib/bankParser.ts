import type {
  ChapterMeta,
  CourseBank,
  CourseUserData,
  ExamConfig,
  Question,
  ScoringPoint,
  SyllabusPoint,
  ZhixuExportPayload,
} from '../types/zhixu';

export interface ParseResult {
  bank: CourseBank;
  warnings: string[];
  errors: string[];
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

export const AI_PROMPT_TEMPLATE = `请将我提供的学习资料整理为「题册」标准文本格式，方便直接粘贴导入。严格遵循以下规则：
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

      const optMatch = rawLine.match(/^([A-E])[\.、．:：\s]+(.+)$/);
      if (optMatch && section !== 'optionAnalysis') {
        opts[optMatch[1]] = optMatch[2].trim();
        section = 'none';
        continue;
      }

      if (section === 'optionAnalysis') {
        const oaMatch = rawLine.match(/^([A-E])[\.、．:：\s]+(.+)$/);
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
      answer: isObj ? answer.toUpperCase().replace(/[^A-E]/g, '') : answer,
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
  kind: 'full' | 'bank' | 'records';
  bank?: CourseBank;
  data?: Partial<CourseUserData>;
  warnings: string[];
}

export function parseAndValidateJsonImport(jsonText: string): NormalizedImport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (e) {
    throw new Error(`JSON 格式解析失败：${e instanceof Error ? e.message : String(e)}`);
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('文件内容必须是有效的 JSON 对象。');
  }

  const obj = parsed as Record<string, unknown>;
  const warnings: string[] = [];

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
    throw new Error('未识别到题库（questions）或学习记录（records/stars/flags）字段。');
  }

  let normalizedBank: CourseBank | undefined;
  if (bankCandidate) {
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
      return {
        id: String(q.id || `Q${idx + 1}`),
        questionType: String(q.questionType || 'A1'),
        points: Number(q.points) || 1,
        subject: q.subject ? String(q.subject) : subject,
        difficulty: q.difficulty ? String(q.difficulty) : undefined,
        stem: String(q.stem || '').trim(),
        group: q.group ? String(q.group) : undefined,
        caseStem: q.caseStem ? String(q.caseStem) : undefined,
        options:
          q.options && typeof q.options === 'object'
            ? (q.options as Record<string, string>)
            : undefined,
        answer: q.answer !== undefined ? String(q.answer) : undefined,
        optionAnalysis:
          q.optionAnalysis && typeof q.optionAnalysis === 'object'
            ? (q.optionAnalysis as Record<string, string>)
            : undefined,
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

    const chapters: ChapterMeta[] = Array.isArray(bankCandidate.chapters) && bankCandidate.chapters.length > 0
      ? (bankCandidate.chapters as ChapterMeta[])
      : Array.from(chapterNames).map((c) => ({ name: c }));

    const syllabus: SyllabusPoint[] = Array.isArray(bankCandidate.syllabus)
      ? (bankCandidate.syllabus as SyllabusPoint[])
      : [];

    normalizedBank = {
      id,
      format: String(bankCandidate.format || 'zhixu.custom.v1'),
      name,
      version: Number(bankCandidate.version) || 1,
      subject,
      subtitle: bankCandidate.subtitle ? String(bankCandidate.subtitle) : undefined,
      isBuiltin: false,
      chapters,
      syllabus,
      questions,
      exam: bankCandidate.exam as ExamConfig | undefined,
      updatedAt: Date.now(),
    };

    if (syllabus.length === 0) {
      warnings.push('该题库未包含独立考纲列表，考纲覆盖页将显示为空或按题目统计。');
    }
  }

  let normalizedData: Partial<CourseUserData> | undefined;
  if (dataCandidate) {
    normalizedData = {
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
    };
  }

  const kind: NormalizedImport['kind'] =
    normalizedBank && normalizedData ? 'full' : normalizedBank ? 'bank' : 'records';

  return {
    kind,
    bank: normalizedBank,
    data: normalizedData,
    warnings,
  };
}

export function buildExportJson(payload: ZhixuExportPayload): string {
  return JSON.stringify(payload, null, 2);
}
