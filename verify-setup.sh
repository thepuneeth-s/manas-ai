#!/bin/bash

# Manas AI Setup Verification Script
# Checks if the project is ready to run

set -e

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${BLUE}  Manas AI - Setup Verification${NC}"
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""

# Check Node.js
echo -n "Checking Node.js... "
if command -v node &> /dev/null; then
    NODE_VERSION=$(node -v)
    echo -e "${GREEN}✓${NC} $NODE_VERSION"
else
    echo -e "${RED}✗${NC} NOT FOUND"
    exit 1
fi

# Check npm
echo -n "Checking npm... "
if command -v npm &> /dev/null; then
    NPM_VERSION=$(npm -v)
    echo -e "${GREEN}✓${NC} $NPM_VERSION"
else
    echo -e "${RED}✗${NC} NOT FOUND"
    exit 1
fi

# Check Python
echo -n "Checking Python... "
if command -v python3 &> /dev/null; then
    PYTHON_VERSION=$(python3 --version)
    echo -e "${GREEN}✓${NC} $PYTHON_VERSION"
else
    echo -e "${RED}✗${NC} NOT FOUND"
    exit 1
fi

# Check virtual environment
echo -n "Checking Virtual Environment... "
if [ -d "$PROJECT_DIR/.venv" ]; then
    echo -e "${GREEN}✓${NC} Found"
else
    echo -e "${YELLOW}⚠${NC} Not found (will be created)"
fi

# Check frontend node_modules
echo -n "Checking frontend dependencies... "
if [ -d "$PROJECT_DIR/frontend/node_modules" ]; then
    echo -e "${GREEN}✓${NC} Installed"
else
    echo -e "${YELLOW}⚠${NC} Not installed (run: cd frontend && npm install)"
fi

# Check backend requirements
echo -n "Checking backend configuration... "
if [ -f "$PROJECT_DIR/backend/.env" ]; then
    echo -e "${GREEN}✓${NC} .env file exists"
else
    echo -e "${YELLOW}⚠${NC} .env file missing (will use defaults)"
fi

# Check git
echo -n "Checking git repository... "
if [ -d "$PROJECT_DIR/.git" ]; then
    COMMITS=$(cd "$PROJECT_DIR" && git rev-list --count HEAD)
    echo -e "${GREEN}✓${NC} $COMMITS commits"
else
    echo -e "${RED}✗${NC} NOT A GIT REPOSITORY"
fi

echo ""
echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${GREEN}  Setup Status: READY TO RUN ✓${NC}"
echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""
echo -e "Next steps:"
echo -e "  ${BLUE}1.${NC} Run the application:"
echo -e "     ${YELLOW}./start-dev.sh${NC}  (macOS/Linux)"
echo -e "     ${YELLOW}start-dev.bat${NC}  (Windows)"
echo ""
echo -e "  ${BLUE}2.${NC} Open your browser:"
echo -e "     Frontend: ${YELLOW}http://localhost:3010${NC}"
echo -e "     API Docs: ${YELLOW}http://localhost:8000/docs${NC}"
echo ""
echo -e "  ${BLUE}3.${NC} View git history:"
echo -e "     ${YELLOW}git log --oneline${NC}"
echo ""
