# Cognito Project Context

## Vision
Create a personal productivity tool that enhances human capability by intelligently managing information context and relationships. The system acts as a bridge between human thought processes and digital information, making it easier to maintain context, discover connections, and focus on what matters.

The system leverages a hierarchical approach to AI, using lightweight models for initial filtering and relationship discovery, while reserving powerful models for deeper analysis and generation. This strategic use of AI capabilities ensures maximum effectiveness while maintaining reasonable costs.

## Core Architecture

### UI Layout
- Left: Document Trees
  - Local directories (nested)
  - Local git repositories
  - Virtual directories (email, API-sourced)
  - Remote sources (Google Drive, etc.)
  - Standard directories:
    - Notes
    - Inbox/Outbox/Sent
    - Intermediate documents
    - Prompts
    - Chats
  - Full hierarchy support within each source
  - Unified navigation across sources

- Center: Interactive Area
  - Main body (context-dependent)
    - Chat history with attached documents
    - Document editing with highlighting
    - Context switching based on interactions
  - Command input
    - Natural language for LLM interactions
    - Slash commands for system operations
    - Context-aware command interpretation

- Right: Metadata Panel
  - Document metadata
  - Chat metadata
  - LLM-generated summaries
  - Relationship graphs
  - Historical context

### Core Features

#### Document-Focused
- Document Sources
  - Local: Files and directories
  - Remote: Cloud storage, web resources
  - Virtual: Email, API responses, database queries
  - Generated: LLM outputs, summaries
- Document Identity
  - URL-based identification
  - Hashtag-based selection
  - Secondary selection patterns for APIs
  - Excerpt selection and handling
- Version Control
  - Hash-based identification
  - Git integration
  - Timestamp-based lookup
- Relationships
  - Types
    - Implementation relationships
    - References and citations
    - Dependencies and impacts
    - Versions and revisions
    - Component relationships
    - Process flows
  - Detection
    - Structure-based detection
    - Semantic similarity
    - Manual definition
    - Strength scoring
- Intelligence
  - Embeddings
    - Multiple granularity levels
    - Quick similarity detection
    - Efficient storage and reuse
  - Summaries
    - Context-aware generation
    - Key point extraction
    - Relationship highlighting

#### Smart Context Management
- Primary Context Specification
  - Intelligent document selection for queries
  - Relationship-based relevance weighting
  - Query-specific importance assessment
- Document-Focused Mode
  - Context stays focused on document evolution
  - Reduced cognitive load through focused context
  - Clear document history
  - Efficient handling of long-running tasks

#### Context Preservation
- Branching chat history
  - Alternative exploration paths
  - Response variants
  - Branch comparison
- Query organization
  - File reference tracking
  - Version linking
  - Reproducible queries
- Dynamic context switching
  - Seamless mode transitions
  - Context preservation
  - Focus maintenance

#### Reactive System
- Document-based event system
  - Change detection
  - Version preservation
  - Prioritized execution
- Action Management
  - Global enable/disable for external actions
  - Confidence thresholds
  - Resource management
- Initial Actions
  - File modifications
  - Script execution
  - Test-driven development support

## User Stories

### Document Creation and Research
- Writing a technical specification
  - System maintains context of related docs
  - Auto-suggests relevant references
  - Tracks document evolution
  - Reactively updates related docs

- Academic research paper
  - Manages citation context
  - Tracks paper versions
  - Auto-updates bibliography
  - Suggests related papers

### Development Workflows
- Test-Driven Development
  - Watches test results
  - Suggests code improvements
  - Maintains context across files
  - Auto-updates documentation
  - Reactively runs tests on changes

- API Development
  - Links specs to implementation
  - Maintains endpoint documentation
  - Suggests test cases
  - Reactively validates consistency

### Communication Management
- Email Thread Management
  - Maintains conversation context
  - Links related documents
  - Suggests responses
  - Auto-drafts follow-ups
  - Reactively updates status

- Project Updates
  - Aggregates relevant changes
  - Generates status reports
  - Maintains stakeholder context
  - Reactively notifies on triggers

### Knowledge Work
- Research Synthesis
  - Connects related sources
  - Generates summaries
  - Identifies key patterns
  - Reactively updates findings

- Decision Documentation
  - Tracks context and rationale
  - Links supporting documents
  - Maintains decision history
  - Reactively flags conflicts

## Implementation Phases

### Phase 1: Core Infrastructure
1. Basic UI layout
2. Document management system
3. Metadata storage
4. File watching system
5. Resource management

### Phase 2: Context Management
1. Chat implementation
2. Document version tracking
3. Basic LLM integration
4. Command parsing
5. Version preservation

### Phase 3: Intelligence Layer
1. LLM query organization
2. Document relationship mapping
3. Metadata generation
4. Context switching logic
5. Confidence scoring

### Phase 4: Reactive System
1. Priority-based event system
2. Resource dependency tracking
3. File modification actions
4. Script execution integration
5. Test-driven development workflow

## Competition Research
Notable projects to monitor for ideas:
- mem.ai
- poppy (whiteboard, semantic web, context into llm)
- groundx.ai
- steady.space
- openwebui.com
- https://www.lesswrong.com/posts/bxt7uCiHam4QXrQAA/cyborgism
- https://www.aisafety.com/landscape-map
- https://www.alignmentforum.org/posts/QBAjndPuFbhEXKcCr/my-understanding-of-what-everyone-in-technical-alignment-is


## Ideas

### Context Patterns
- Progressive Context Building
  - Start with minimal context
  - Add relevant info based on interaction
  - Preserve useful context paths
  - Discard irrelevant branches

- Context Switching
  - Task-based context groups
  - Quick context restoration
  - Cross-context relationship tracking
  - Context merge for related tasks

### Attention Management
- Focus Tracking
  - Document usage patterns
  - Time spent per context
  - Context switch frequency
  - Productivity analytics

- Priority Management
  - Task urgency detection
  - Context importance scoring
  - Interruption management
  - Focus preservation

### Information Patterns
- Knowledge Graphs
  - Relationship-based navigation
  - Impact analysis
  - Knowledge gap detection
  - Learning path suggestion

- Organization Patterns
  - Auto-categorization
  - Relationship-based filing
  - Access pattern optimization
  - Archive management

### Usage Patterns
- Back-and-forth
  - AI does something and responds when it can, or asks for help.
  - Auto-branch chat on handling lists of responses, then merge.

## Outstanding Questions
- Best approach for embedding storage
- Optimal caching strategy
- Large document set handling
- Security considerations
- Document format impact
- Summary quality metrics
- Transformers.js potential
- Model selection automation
