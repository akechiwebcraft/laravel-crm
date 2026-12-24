<?php

namespace App\Support;

use Illuminate\Validation\ValidationException;

/**
 * A parsed CSV file: header row plus data rows keyed by header.
 *
 * Handles a UTF-8 BOM, comma / semicolon / tab delimiters (sniffed from the
 * header line), quoted cells with embedded delimiters and line breaks, blank
 * and missing headers, and repeated headers. Blank lines are dropped, and an
 * exact repeat of an earlier row is dropped and counted.
 */
final class CsvTable
{
    public const MAX_ROWS = 5000;

    /**
     * @param  list<string>  $headers
     * @param  list<array{line: int, cells: array<string, string>}>  $rows
     */
    private function __construct(
        public readonly array $headers,
        public readonly array $rows,
        public readonly int $duplicates,
    ) {}

    public static function parse(string $content): self
    {
        $content = preg_replace('/^\xEF\xBB\xBF/', '', $content) ?? $content;
        if (! mb_check_encoding($content, 'UTF-8')) {
            // Spreadsheet exports on Windows are often Windows-1252.
            $content = mb_convert_encoding($content, 'UTF-8', 'Windows-1252');
        }

        $stream = fopen('php://temp', 'r+');
        fwrite($stream, $content);
        rewind($stream);

        $firstLine = strtok($content, "\r\n") ?: '';
        $delimiter = self::sniffDelimiter($firstLine);

        $header = fgetcsv($stream, null, $delimiter, '"', '');
        if ($header === false || self::blank($header)) {
            fclose($stream);
            throw ValidationException::withMessages(['content' => 'The file is empty. The first line must be a header row.']);
        }
        $headers = self::headers($header);

        $rows = [];
        $seen = [];
        $duplicates = 0;
        $line = 1;
        while (($cells = fgetcsv($stream, null, $delimiter, '"', '')) !== false) {
            $line++;
            if (self::blank($cells)) {
                continue;
            }
            $row = [];
            foreach ($headers as $i => $name) {
                $row[$name] = trim((string) ($cells[$i] ?? ''));
            }
            $hash = md5(serialize($row));
            if (isset($seen[$hash])) {
                $duplicates++;

                continue;
            }
            $seen[$hash] = true;
            $rows[] = ['line' => $line, 'cells' => $row];
            if (count($rows) > self::MAX_ROWS) {
                fclose($stream);
                throw ValidationException::withMessages(['content' => 'A file can have at most '.self::MAX_ROWS.' rows. Split it and import each part.']);
            }
        }
        fclose($stream);

        if ($rows === []) {
            throw ValidationException::withMessages(['content' => 'The file has a header row but no data rows.']);
        }

        return new self($headers, $rows, $duplicates);
    }

    private static function sniffDelimiter(string $line): string
    {
        $best = ',';
        $bestCount = 0;
        foreach ([',', ';', "\t"] as $candidate) {
            $count = substr_count($line, $candidate);
            if ($count > $bestCount) {
                [$best, $bestCount] = [$candidate, $count];
            }
        }

        return $best;
    }

    /** @param  list<string|null>  $cells */
    private static function blank(array $cells): bool
    {
        foreach ($cells as $cell) {
            if (trim((string) $cell) !== '') {
                return false;
            }
        }

        return true;
    }

    /**
     * @param  list<string|null>  $raw
     * @return list<string>
     */
    private static function headers(array $raw): array
    {
        $headers = [];
        $used = [];
        foreach ($raw as $i => $cell) {
            $name = mb_substr(trim((string) $cell), 0, 110);
            if ($name === '') {
                $name = 'Column '.($i + 1);
            }
            $base = $name;
            $n = 1;
            while (isset($used[mb_strtolower($name)])) {
                $name = $base.' ('.(++$n).')';
            }
            $used[mb_strtolower($name)] = true;
            $headers[] = $name;
        }

        return $headers;
    }
}
