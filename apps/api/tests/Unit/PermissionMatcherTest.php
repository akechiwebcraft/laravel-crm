<?php

namespace Tests\Unit;

use App\Authorization\PermissionMatcher;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class PermissionMatcherTest extends TestCase
{
    public static function cases(): array
    {
        return [
            'exact' => ['crm.lead.create', 'crm.lead.create', true],
            'global wildcard' => ['*', 'crm.lead.create', true],
            'module wildcard' => ['crm.*', 'crm.lead.create', true],
            'entity wildcard' => ['crm.lead.*', 'crm.lead.delete', true],
            'wildcard covers its own prefix' => ['crm.lead.*', 'crm.lead', true],
            'segment boundary' => ['crm.lead.*', 'crm.leads.create', false],
            'different module' => ['crm.*', 'billing.invoice.read', false],
            'different action' => ['crm.lead.read', 'crm.lead.create', false],
            'no partial prefix match' => ['crm', 'crm.lead.read', false],
        ];
    }

    #[DataProvider('cases')]
    public function test_matches(string $granted, string $requested, bool $expected): void
    {
        $this->assertSame($expected, PermissionMatcher::matches($granted, $requested));
    }

    public function test_any(): void
    {
        $this->assertTrue(PermissionMatcher::any(['crm.contact.read', 'crm.lead.*'], 'crm.lead.update'));
        $this->assertFalse(PermissionMatcher::any([], 'crm.lead.read'));
    }
}
