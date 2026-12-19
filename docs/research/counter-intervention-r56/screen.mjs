// Retrieve passages only. Neither a keyword nor a sequence of verbs proves an intervention.
const cues = /制[其去住印枭]|救[应护]|去[其印枭]|护[官印食财]|卫[官财食印]|存[官食财]|破印|克印|解[其救]|不受[伤克制]|反得|反[能可]|仍[能可]|破丑|不制其|不能[克制].{0,4}[水火木金土]|去.{0,3}之病|制.{0,3}之病|[克制].{0,3}忌神|制.{0,3}护|去.{0,3}护|[破克制]其[甲乙丙丁戊己庚辛壬癸]/;

export function screen(records) {
    return records.filter(r => cues.test(r.passage));
}
