<?php

namespace App\Assistant;

use RuntimeException;

/** The model could not answer; the message is safe to show to the user. */
class AssistantUnavailable extends RuntimeException {}
