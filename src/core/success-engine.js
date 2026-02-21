/**
 * success-engine.js — 成果変換エンジン
 * 
 * 蓄積された名刺、占い、攻略データから「お礼メール」や「提案書骨子」を生成する。
 * ブラウザ環境で動作するため、高度な LLM の代わりに洗練されたルールベース・テンプレートを使用。
 */

/**
 * お礼メール案を生成する
 * @param {SessionSchema} session 
 * @returns {Promise<string>}
 */
export async function generateThankYouEmail(session) {
    await _simulateThinking();

    const bc = session.businessCard || {};
    const fp = session.fortuneProfile || {};
    const sm = fp.strategyMemo || { keywords: [] };

    const company = bc.companyName || '御社';
    const name = bc.personName || 'ご担当者様';
    const title = bc.title ? `${bc.title} ` : '';

    // 性格タイプに基づいた文体設定
    const style = _getStyleConfig(fp.lifePathNumber);

    // 商談中のキーワード抽出（上位3つ）
    const keywords = sm.keywords.slice(0, 3).join('・') || '今後の展開';

    let body = `${company}\n${title}${name} 様\n\n`;
    body += `本日はお忙しい中、貴重なお時間をいただき誠にありがとうございました。\n\n`;

    // 導入：性格に合わせたアプローチ
    body += `${style.intro}\n\n`;

    // 本文：商談内容の肯定
    body += `商談の中で伺いました「${keywords}」というキーワードは、${style.followUp}\n\n`;

    // 攻略メモのキラーフレーズを1つ織り交ぜる
    if (sm.preferredStyle) {
        body += `次回は、${name}様が重視されている「${sm.preferredStyle}」に沿った具体的なプランをご用意させていただきます。\n\n`;
    }

    // 結び
    body += `${style.close}\n\n`;
    body += `--------------------------------------------------\n`;
    body += `※本メールは「豪鬼の右足」サクセスエンジンにより、\n`;
    body += `　${name}様の深層心理と商談内容を同期して作成されました。`;

    return body;
}

/**
 * 次回提案骨子を生成する
 * @param {SessionSchema} session 
 * @returns {Promise<string>}
 */
export async function generateProposalOutline(session) {
    await _simulateThinking();

    const fp = session.fortuneProfile || {};
    const sm = fp.strategyMemo || { keywords: [] };
    const name = session.businessCard?.personName || 'お客様';

    let outline = `【次回提案ロードマップ：${name} 様 専用戦略】\n`;
    outline += `==================================================\n\n`;

    // 決断スタイルに基づいた落とし所
    outline += `■ 1. 合意形成の落とし所\n`;
    outline += `   - ${name}様は「${sm.decisionSpeed || '慎重'}」な決断スタイルです。\n`;
    outline += `   - ${sm.preferredStyle || '全体像'} を意識した、納得感のある着地点を提示してください。\n\n`;

    // 推奨スケジュール
    outline += `■ 2. 推奨アクション・スケジュール\n`;
    outline += `   - STEP 1 (3日以内): ${sm.keywords[0] || 'ヒアリング内容'}の深掘り資料を送付\n`;
    outline += `   - STEP 2 (1週間後): 「${sm.keywords[1] || 'コスト対効果'}」にフォーカスした再提案\n`;
    outline += `   - STEP 3 (2週間後): 最終的な合意形成（クロージング）\n\n`;

    // 絶対遵守のタブー
    if (sm.taboo) {
        outline += `⚠️ 注意事項（対人タブー）\n`;
        outline += `   - ${sm.taboo} は絶対に避けること。\n`;
    }

    outline += `\n■ 3. 刺さる攻めワード (優先順)\n`;
    sm.keywords.forEach((kw, i) => {
        outline += `   ${i + 1}. 「${kw}」\n`;
    });

    return outline;
}

// -----------------------------------------------------------------------
// 非公開ヘルパー
// -----------------------------------------------------------------------

async function _simulateThinking() {
    return new Promise(resolve => setTimeout(resolve, 1500));
}

function _getStyleConfig(lifePath) {
    const configs = {
        1: {
            intro: "本日の商談では、御社のビジョンとリーダーシップの重要性を改めて確信いたしました。",
            followUp: "今後のスピード感ある事業展開において、決定的な解決策になると確信しております。",
            close: "次回、即断即決を支援する「最短ルート」の提案書を持参いたします。今後ともよろしくお願い申し上げます。"
        },
        2: {
            intro: "本日は、様々なお話を伺い、大変実りある共感の時間を過ごさせていただきました。",
            followUp: "組織の調和と円滑なコミュニケーションを支える、大切な要素であると感じております。",
            close: "今後も密に連携を取りながら、最善のパートナーとして歩んでいければ幸いです。何卒よろしくお願い申し上げます。"
        },
        3: {
            intro: "大変クリエイティブで、未来への可能性を感じさせる刺激的な商談をありがとうございました！",
            followUp: "ワクワクするようなシナジーを生み出す、最大のチャンスになると感じております。",
            close: "情熱を持って、最高のアウトプットを形にいたします。次回のディスカッションも楽しみにしております！"
        },
        4: {
            intro: "本日の商談を通して、御社の堅実な体制と、緻密な計画の重要性を深く拝承いたしました。",
            followUp: "中長期的な安定と、確実な成果を担保するための、不可欠なステップになると認識しております。",
            close: "細部にまでこだわった「リスクのない」移行計画案を作成いたします。引き続き、よろしくお願い申し上げます。"
        }
    };

    // デフォルト（5-9）はバランス型
    return configs[lifePath] || {
        intro: "本日は貴重なヒアリングの機会をいただき、誠にありがとうございました。",
        followUp: "御社の課題解決において、非常に重要な示唆を含んでいると感じております。",
        close: "今回の内容を精査し、最適なご提案をまとめさせていただきます。何卒よろしくお願い申し上げます。"
    };
}
