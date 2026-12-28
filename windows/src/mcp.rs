//! `farah --mcp`: a local MCP server for the Claude app, over stdin and stdout. It hands each mood to the running Farah.

use serde_json::{Value, json};
use std::io::{BufRead, Write};

pub const MOODS: [&str; 18] = [
    "neutral", "smirk", "side_glance", "offended", "smug", "fond", "curious", "thinking", "skeptical", "eye_roll", "laughing", "stubborn", "conceding", "concerned",
    "flustered", "startled", "focused", "sleepy",
];

/// `show` gives a mood to Farah and says whether she got it.
pub fn serve(input: impl BufRead, mut output: impl Write, show: impl Fn(&str) -> Result<(), String>) -> std::io::Result<()> {
    for line in input.lines() {
        let line = line?;
        if line.trim().is_empty() {
            continue;
        }
        let answer = match serde_json::from_str::<Value>(&line) {
            Ok(request) => answer(&request, &show),
            Err(_) => Some(json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32700, "message": "Parse error" } })),
        };
        if let Some(answer) = answer {
            writeln!(output, "{answer}")?;
            output.flush()?;
        }
    }
    Ok(())
}

fn answer(request: &Value, show: &impl Fn(&str) -> Result<(), String>) -> Option<Value> {
    let id = request.get("id")?; // a notification has none and gets no answer
    let result = match request["method"].as_str().unwrap_or_default() {
        "initialize" => Ok(json!({
            "protocolVersion": request["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18"),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "farah", "version": env!("CARGO_PKG_VERSION") }
        })),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": [{
            "name": "set_mood",
            "title": "Set Farah's mood",
            "description": "Changes the face of Farah, the drawn companion on the user's desktop. Call it once per reply, with the mood that honestly fits that reply. If you also end replies with a [mood: ...] tag, use the same mood here.",
            "inputSchema": { "type": "object", "properties": { "mood": { "type": "string", "enum": MOODS } }, "required": ["mood"], "additionalProperties": false },
            "annotations": { "readOnlyHint": false, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false }
        }] })),
        "tools/call" if request["params"]["name"] == "set_mood" => {
            let mood = request["params"]["arguments"]["mood"].as_str().unwrap_or_default();
            let said = if MOODS.contains(&mood) { show(mood) } else { Err(format!("Unknown mood. Use one of: {}", MOODS.join(", "))) };
            let (text, failed) = said.map_or_else(|e| (e, true), |()| ("ok".into(), false));
            Ok(json!({ "content": [{ "type": "text", "text": text }], "isError": failed }))
        }
        "tools/call" => Err((-32602, "Unknown tool")),
        _ => Err((-32601, "Method not found")),
    };
    Some(match result {
        Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
        Err((code, message)) => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } }),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn speaks_mcp() {
        let input = [
            r#"{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-11-25"}}"#,
            r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#,
            r#"{"jsonrpc":"2.0","id":1,"method":"tools/list"}"#,
            r#"{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"set_mood","arguments":{"mood":"smug"}}}"#,
            r#"{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"set_mood","arguments":{"mood":"hungry"}}}"#,
            r#"{"jsonrpc":"2.0","id":4,"method":"resources/list"}"#,
        ];
        let (mut output, shown) = (Vec::new(), std::cell::RefCell::new(Vec::new()));
        serve(input.join("\n").as_bytes(), &mut output, |m| { shown.borrow_mut().push(m.to_owned()); Ok(()) }).unwrap();
        let lines: Vec<Value> = String::from_utf8(output).unwrap().lines().map(|l| serde_json::from_str(l).unwrap()).collect();
        assert_eq!(lines.len(), 5);
        assert_eq!(lines[0]["result"]["protocolVersion"], "2025-11-25");
        assert_eq!(lines[1]["result"]["tools"][0]["name"], "set_mood");
        assert_eq!((&lines[2]["result"]["isError"], &lines[3]["result"]["isError"]), (&json!(false), &json!(true)));
        assert_eq!(lines[4]["error"]["code"], -32601);
        assert_eq!(*shown.borrow(), ["smug"]);
    }
}
